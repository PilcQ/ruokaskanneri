Pod::Spec.new do |s|
  s.name           = 'RuokaOcr'
  s.version        = '0.1.0'
  s.summary        = 'On-device ingredient-label text recognition (Apple Vision)'
  s.description    = 'On-device ingredient-label text recognition (Apple Vision) for Ruokaskanneri'
  s.license        = 'MIT'
  s.author         = 'Ruokaskanneri'
  s.homepage       = 'https://github.com/PilcQ/ruokaskanneri'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end
