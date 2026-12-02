const { registerRootComponent } = require('expo');
const { AppRegistry, Platform } = require('react-native');
const React = require('react');
if (Platform.OS === 'android') require('./src/notificationDriver');
const App = require('./App').default;

registerRootComponent(App);
AppRegistry.registerComponent(
  'MedCareAlarm',
  () =>
    function AlarmRoot() {
      return React.createElement(App, { alarmOnly: true });
    },
);
