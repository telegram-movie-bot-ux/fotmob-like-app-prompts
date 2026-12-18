/** Apple Watch app: your live or next match, sent from the iPhone app over WatchConnectivity. */
/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'watch',
  name: 'PitchsideWatch',
  displayName: 'Pitchside',
  deploymentTarget: '10.0',
  frameworks: ['SwiftUI', 'WatchConnectivity'],
  colors: { $accent: '#C6FF3D' },
};
