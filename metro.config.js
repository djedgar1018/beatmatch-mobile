// Sentry: assigns Debug IDs to bundles + source maps so crash stacks map back to source.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
