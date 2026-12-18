import ActivityKit
import Foundation

/// Keep identical to modules/pitchside-native/ios/PitchsideMatchAttributes.swift and to
/// MatchContentState in apps/api/src/liveactivity/live-activity.service.ts.
public struct PitchsideMatchAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    public var home: Int
    public var away: Int
    public var minute: String
    public var status: String
    public var lastEvent: String?
  }
  public var fixtureId: String
  public var homeName: String
  public var awayName: String
  public var homeCode: String
  public var awayCode: String
  public var competition: String
}
