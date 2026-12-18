Pod::Spec.new do |s|
  s.name           = 'PitchsideNative'
  s.version        = '0.1.0'
  s.summary        = 'Live Activities and Apple Watch link for Pitchside'
  s.author         = 'Pitchside'
  s.homepage       = 'https://github.com/telegram-movie-bot-ux/fotmob-like-app-prompts'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '16.2' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
