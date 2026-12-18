import ActivityKit
import SwiftUI
import WidgetKit

// MARK: - Shared snapshot (written by the app through the app group; see src/widgets/publish.ios.ts)

struct WidgetMatch: Codable {
  let id: String, competition: String, home: String, away: String, homeCode: String, awayCode: String
  let homeScore: Int?, awayScore: Int?
  let live: Bool, clock: String, kickoff: String
}
struct WidgetSnapshot: Codable { let updatedAt: String; let match: WidgetMatch?; let hideScores: Bool }

enum SnapshotStore {
  static let group = "group.app.pitchside.mobile"
  static func load() -> WidgetSnapshot? {
    guard let raw = UserDefaults(suiteName: group)?.string(forKey: "snapshot"), let data = raw.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(WidgetSnapshot.self, from: data)
  }
}

// MARK: - Next match widget

struct MatchEntry: TimelineEntry { let date: Date; let snapshot: WidgetSnapshot? }

struct MatchProvider: TimelineProvider {
  func placeholder(in context: Context) -> MatchEntry { MatchEntry(date: .now, snapshot: nil) }
  func getSnapshot(in context: Context, completion: @escaping (MatchEntry) -> Void) { completion(MatchEntry(date: .now, snapshot: SnapshotStore.load())) }
  func getTimeline(in context: Context, completion: @escaping (Timeline<MatchEntry>) -> Void) {
    let snap = SnapshotStore.load()
    // Live: ask again soon. Otherwise every 30 minutes (the app also reloads us when it updates the snapshot).
    let next = Calendar.current.date(byAdding: .minute, value: snap?.match?.live == true ? 5 : 30, to: .now)!
    completion(Timeline(entries: [MatchEntry(date: .now, snapshot: snap)], policy: .after(next)))
  }
}

struct MatchWidgetView: View {
  let entry: MatchEntry
  @Environment(\.widgetFamily) var family

  var body: some View {
    if let m = entry.snapshot?.match {
      let showScore = m.homeScore != nil && entry.snapshot?.hideScores != true
      VStack(alignment: .leading, spacing: 6) {
        Text(m.competition).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        HStack {
          Text(m.homeCode).font(.headline)
          Spacer()
          Text(showScore ? "\(m.homeScore!) - \(m.awayScore!)" : (m.live ? "• - •" : kickoffTime(m.kickoff)))
            .font(.title2.weight(.heavy)).foregroundStyle(m.live ? Color("$accent") : .primary)
          Spacer()
          Text(m.awayCode).font(.headline)
        }
        Text(m.live ? "LIVE \(m.clock)" : (m.homeScore != nil ? m.clock : kickoffDay(m.kickoff)))
          .font(.caption).foregroundStyle(m.live ? Color("$accent") : .secondary)
      }
      .widgetURL(URL(string: "pitchside://match/\(m.id)"))
    } else {
      Text("Follow a team in Pitchside to see its next match here.").font(.caption)
    }
  }

  private func date(_ iso: String) -> Date? { ISO8601DateFormatter.withFraction.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) }
  private func kickoffTime(_ iso: String) -> String { date(iso).map { $0.formatted(date: .omitted, time: .shortened) } ?? "" }
  private func kickoffDay(_ iso: String) -> String { date(iso).map { $0.formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated)) } ?? "" }
}

extension ISO8601DateFormatter {
  static let withFraction: ISO8601DateFormatter = { let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return f }()
}

struct NextMatchWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "NextMatch", provider: MatchProvider()) { entry in
      if #available(iOS 17.0, *) {
        MatchWidgetView(entry: entry).containerBackground(Color("$widgetBackground"), for: .widget)
      } else {
        MatchWidgetView(entry: entry).padding().background(Color("$widgetBackground"))
      }
    }
    .configurationDisplayName("Next match")
    .description("Your team's live or next match.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
  }
}

// MARK: - Live Activity (Lock Screen + Dynamic Island)

struct MatchLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: PitchsideMatchAttributes.self) { ctx in
      VStack(spacing: 6) {
        Text(ctx.attributes.competition).font(.caption2).foregroundStyle(.secondary)
        HStack {
          Text(ctx.attributes.homeName).font(.headline).lineLimit(1)
          Spacer()
          Text("\(ctx.state.home) - \(ctx.state.away)").font(.title.weight(.heavy))
          Spacer()
          Text(ctx.attributes.awayName).font(.headline).lineLimit(1)
        }
        HStack {
          Text(ctx.state.minute).font(.caption.weight(.bold)).foregroundStyle(Color("$accent"))
          if let e = ctx.state.lastEvent { Text(e).font(.caption).foregroundStyle(.secondary).lineLimit(1) }
        }
      }
      .padding()
      .activityBackgroundTint(Color("pitchGreen").opacity(0.9))
      .widgetURL(URL(string: "pitchside://match/\(ctx.attributes.fixtureId)"))
    } dynamicIsland: { ctx in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) { Text(ctx.attributes.homeCode).font(.headline) }
        DynamicIslandExpandedRegion(.trailing) { Text(ctx.attributes.awayCode).font(.headline) }
        DynamicIslandExpandedRegion(.center) { Text("\(ctx.state.home) - \(ctx.state.away)").font(.title2.weight(.heavy)) }
        DynamicIslandExpandedRegion(.bottom) {
          Text([ctx.state.minute, ctx.state.lastEvent].compactMap { $0 }.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary)
        }
      } compactLeading: {
        Text("\(ctx.attributes.homeCode) \(ctx.state.home)").font(.caption.weight(.bold))
      } compactTrailing: {
        Text("\(ctx.state.away) \(ctx.attributes.awayCode)").font(.caption.weight(.bold))
      } minimal: {
        Text("\(ctx.state.home)-\(ctx.state.away)").font(.caption2.weight(.bold))
      }
      .widgetURL(URL(string: "pitchside://match/\(ctx.attributes.fixtureId)"))
      .keylineTint(Color("$accent"))
    }
  }
}

@main
struct PitchsideWidgetBundle: WidgetBundle {
  var body: some Widget {
    NextMatchWidget()
    MatchLiveActivity()
  }
}
