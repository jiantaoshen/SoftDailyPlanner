import * as TaskManager from 'expo-task-manager';
import * as BackgroundTask from 'expo-background-task';
import { sync, refreshPresentation } from './offline';
import { activeAccount, setup } from './store.native';
import { currentSession, restore, sessionGeneration } from '../../shared/api/session';
const NAME = 'lightmanager-opportunistic-sync';
TaskManager.defineTask(NAME, async () => {
  try {
    const generation = sessionGeneration();
    const session = await restore();
    if (!session) return BackgroundTask.BackgroundTaskResult.Success;
    const account = session.user.id;
    const matches = () => sessionGeneration() === generation && currentSession()?.user.id === account
      && (!activeAccount() || activeAccount() === account);
    await setup(account, matches);
    if (!matches()) return BackgroundTask.BackgroundTaskResult.Success;
    await refreshPresentation();
    if (!session.accessToken) return BackgroundTask.BackgroundTaskResult.Failed;
    if (!matches()) return BackgroundTask.BackgroundTaskResult.Success;
    await sync();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});
export async function registerBackground() {
  try {
    await BackgroundTask.registerTaskAsync(NAME, { minimumInterval: 30 });
  }
  catch { /* Android OEM/system may restrict background tasks. Foreground sync remains authoritative. */ }
}
export async function unregisterBackground() {
  try {
    await BackgroundTask.unregisterTaskAsync(NAME);
  } catch { }
}
