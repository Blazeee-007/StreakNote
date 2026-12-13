module.exports = ({ config }) => {
  const scheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME
  if (scheme)
    config.plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: scheme }])
  return config
}
