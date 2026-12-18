import ActivityKit
import ExpoModulesCore
import Foundation
import WatchConnectivity

/// iOS-only helpers the JS side calls through `requireOptionalNativeModule('PitchsideNative')`:
/// starting and ending match Live Activities, reporting their APNs tokens, and sending the
/// latest match to the Apple Watch app.
public class PitchsideNativeModule: Module {
  private let watch = WatchLink()

  public func definition() -> ModuleDefinition {
    Name("PitchsideNative")
    Events("onPushToStartToken", "onActivityToken", "onActivityEnded")

    OnCreate { self.watch.activate() }

    Function("areActivitiesEnabled") { () -> Bool in
      if #available(iOS 16.2, *) { return ActivityAuthorizationInfo().areActivitiesEnabled }
      return false
    }

    /// Starts a Live Activity for a match and streams its push token to JS.
    AsyncFunction("start") { (attributes: [String: Any], state: [String: Any]) throws -> String in
      guard #available(iOS 16.2, *) else { throw Exception(name: "Unsupported", description: "Live Activities need iOS 16.2") }
      let attrs = try Self.decode(PitchsideMatchAttributes.self, attributes)
      let content = try Self.decode(PitchsideMatchAttributes.ContentState.self, state)
      if let existing = Activity<PitchsideMatchAttributes>.activities.first(where: { $0.attributes.fixtureId == attrs.fixtureId }) {
        return existing.id
      }
      let activity = try Activity.request(attributes: attrs, content: .init(state: content, staleDate: nil), pushType: .token)
      Task {
        for await data in activity.pushTokenUpdates {
          self.sendEvent("onActivityToken", ["fixtureId": attrs.fixtureId, "activityId": activity.id, "token": data.map { String(format: "%02x", $0) }.joined()])
        }
      }
      Task {
        for await state in activity.activityStateUpdates where state == .ended || state == .dismissed {
          self.sendEvent("onActivityEnded", ["fixtureId": attrs.fixtureId, "activityId": activity.id])
        }
      }
      return activity.id
    }

    AsyncFunction("end") { (fixtureId: String) in
      guard #available(iOS 16.2, *) else { return }
      for a in Activity<PitchsideMatchAttributes>.activities where a.attributes.fixtureId == fixtureId {
        await a.end(nil, dismissalPolicy: .immediate)
      }
    }

    Function("runningFixtureIds") { () -> [String] in
      guard #available(iOS 16.2, *) else { return [] }
      return Activity<PitchsideMatchAttributes>.activities.map { $0.attributes.fixtureId }
    }

    /// iOS 17.2+: a token the server uses to start an activity at kick-off without opening the app.
    Function("observePushToStart") {
      guard #available(iOS 17.2, *) else { return }
      Task {
        for await data in Activity<PitchsideMatchAttributes>.pushToStartTokenUpdates {
          self.sendEvent("onPushToStartToken", ["token": data.map { String(format: "%02x", $0) }.joined()])
        }
      }
    }

    /// Sends the widget snapshot (JSON string) to the watch app.
    Function("sendToWatch") { (json: String) in self.watch.send(json) }
  }

  private static func decode<T: Decodable>(_ type: T.Type, _ dict: [String: Any]) throws -> T {
    let data = try JSONSerialization.data(withJSONObject: dict)
    return try JSONDecoder().decode(type, from: data)
  }
}

/// Keeps the watch's copy of the latest match current. Application context survives
/// the watch app being closed: it gets the newest value next time it opens.
final class WatchLink: NSObject, WCSessionDelegate {
  func activate() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }
  func send(_ json: String) {
    guard WCSession.isSupported(), WCSession.default.activationState == .activated, WCSession.default.isWatchAppInstalled else { return }
    try? WCSession.default.updateApplicationContext(["snapshot": json])
  }
  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
}
