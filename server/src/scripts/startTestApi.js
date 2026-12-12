import { launchTestApi } from './testApiLauncher.js';

try {
  const child = launchTestApi();
  child.on('error', () => {
    console.error('Guarded test API process could not be started.');
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    process.exitCode = code ?? 1;
  });
} catch {
  console.error('Test API launch refused. Check the explicit opt-in and isolated test database configuration.');
  process.exitCode = 1;
}
