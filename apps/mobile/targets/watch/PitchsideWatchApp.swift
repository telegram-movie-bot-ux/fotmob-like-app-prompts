import SwiftUI
import WatchConnectivity

struct WatchMatch: Codable {
  let id: String, competition: String, homeCode: String, awayCode: String
  let homeScore: Int?, awayScore: Int?
  let live: Bool, clock: String, kickoff: String
}
struct WatchSnapshot: Codable { let updatedAt: String; let match: WatchMatch?; let hideScores: Bool }

/// Receives the snapshot the phone sends (PitchsideNativeModule.sendToWatch) and keeps the last one.
final class PhoneLink: NSObject, ObservableObject, WCSessionDelegate {
  @Published var snapshot: WatchSnapshot?
  @Published var revealed = false

  override init() {
    super.init()
    if let raw = UserDefaults.standard.string(forKey: "snapshot") { snapshot = Self.decode(raw) }
    if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
  }
  static func decode(_ raw: String) -> WatchSnapshot? { raw.data(using: .utf8).flatMap { try? JSONDecoder().decode(WatchSnapshot.self, from: $0) } }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    if let raw = session.receivedApplicationContext["snapshot"] as? String { apply(raw) }
  }
  func session(_ session: WCSession, didReceiveApplicationContext ctx: [String: Any]) {
    if let raw = ctx["snapshot"] as? String { apply(raw) }
  }
  private func apply(_ raw: String) {
    UserDefaults.standard.set(raw, forKey: "snapshot")
    DispatchQueue.main.async { self.snapshot = Self.decode(raw); self.revealed = false }
  }
}

struct MatchView: View {
  @ObservedObject var link: PhoneLink
  var body: some View {
    if let m = link.snapshot?.match {
      let hidden = link.snapshot?.hideScores == true && !link.revealed
      VStack(spacing: 8) {
        Text(m.competition).font(.footnote).foregroundStyle(.secondary).lineLimit(1)
        HStack {
          Text(m.homeCode).font(.headline)
          Spacer()
          if let h = m.homeScore, let a = m.awayScore, !hidden {
            Text("\(h) - \(a)").font(.title2.weight(.heavy)).foregroundStyle(m.live ? Color.accentColor : .primary)
          } else if m.homeScore != nil {
            Button("Reveal") { link.revealed = true }.font(.caption)
          } else {
            Text(m.clock).font(.title3.weight(.bold))
          }
          Spacer()
          Text(m.awayCode).font(.headline)
        }
        if m.live { Text("LIVE \(m.clock)").font(.caption.weight(.bold)).foregroundStyle(Color.accentColor) }
      }
      .padding()
    } else {
      Text("Open Pitchside on your iPhone and follow a team.").font(.footnote).multilineTextAlignment(.center).padding()
    }
  }
}

@main
struct PitchsideWatchApp: App {
  @StateObject private var link = PhoneLink()
  var body: some Scene { WindowGroup { MatchView(link: link) } }
}
