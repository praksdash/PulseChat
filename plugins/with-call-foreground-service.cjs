const { withAndroidManifest } = require('@expo/config-plugins');

function upsertNamedEntry(entries, name, attributes) {
  const current = entries.find((entry) => entry?.$?.['android:name'] === name);
  if (current) {
    current.$ = { ...current.$, ...attributes, 'android:name': name };
    return;
  }
  entries.push({ $: { 'android:name': name, ...attributes } });
}

module.exports = function withCallForegroundService(config) {
  return withAndroidManifest(config, (nextConfig) => {
    const manifest = nextConfig.modResults.manifest;
    manifest.$ = {
      ...manifest.$,
      'xmlns:tools': manifest.$?.['xmlns:tools'] ?? 'http://schemas.android.com/tools',
    };

    const application = manifest.application?.[0];
    if (!application) throw new Error('PulseChat Android application manifest is unavailable.');

    application.service = application.service ?? [];
    upsertNamedEntry(
      application.service,
      'com.supersami.foregroundservice.ForegroundService',
      {
        'android:exported': 'false',
        'android:foregroundServiceType': 'microphone',
        'android:stopWithTask': 'false',
      },
    );
    upsertNamedEntry(
      application.service,
      'com.supersami.foregroundservice.ForegroundServiceTask',
      { 'android:exported': 'false' },
    );

    application['meta-data'] = application['meta-data'] ?? [];
    upsertNamedEntry(
      application['meta-data'],
      'com.supersami.foregroundservice.notification_channel_name',
      { 'android:value': 'Calls in progress' },
    );
    upsertNamedEntry(
      application['meta-data'],
      'com.supersami.foregroundservice.notification_channel_description',
      { 'android:value': 'Keeps an active PulseChat call connected' },
    );

    // Version 2.2.5 ships a library-manifest launcher activity that does not
    // exist and would compete with Expo's real MainActivity. Remove only that
    // library declaration during manifest merge.
    application.activity = application.activity ?? [];
    upsertNamedEntry(
      application.activity,
      'com.supersami.foregroundservice.MainActivity',
      { 'tools:node': 'remove' },
    );

    return nextConfig;
  });
};
