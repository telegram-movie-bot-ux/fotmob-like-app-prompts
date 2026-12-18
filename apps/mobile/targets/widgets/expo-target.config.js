/** Home Screen / Lock Screen widgets and the match Live Activity (Dynamic Island). */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'PitchsideWidgets',
  displayName: 'Pitchside',
  deploymentTarget: '16.2',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit'],
  colors: { $accent: '#C6FF3D', $widgetBackground: { color: '#F5F7F6', darkColor: '#072A1B' }, pitchGreen: '#146B45' },
  entitlements: { 'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'] },
});
