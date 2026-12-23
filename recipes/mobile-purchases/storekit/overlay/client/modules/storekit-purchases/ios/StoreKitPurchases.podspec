Pod::Spec.new do |s|
  s.name = 'StoreKitPurchases'
  s.version = '0.1.0'
  s.summary = 'StoreKit 2 purchases with server verification.'
  s.description = s.summary
  s.license = { :type => 'MIT' }
  s.author = 'App maintainer'
  s.homepage = 'https://docs.expo.dev/modules/'
  # Local-only pod; Expo autolinking supplies its filesystem path.
  s.source = { :git => 'https://github.com/matthewliu/matt-agentic-app-recipes.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'StoreKit'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
