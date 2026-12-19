// Web builds for GitHub Pages are served from a sub-path: EXPO_BASE_URL=/ruokaskanneri-web
module.exports = ({ config }) => ({
  ...config,
  experiments: { ...config.experiments, baseUrl: process.env.EXPO_BASE_URL || undefined },
});
