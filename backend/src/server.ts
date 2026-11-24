import { app } from './app';
import { env } from './config/env';
import { initSubscriptionCron } from './jobs/subscriptionExpiryJob';
import { initBackupCron } from './jobs/backupJob';

app.listen(env.PORT, () => {
  console.log(`API running on http://localhost:${env.PORT}`);

  // Initialize automated background jobs
  initSubscriptionCron();
  initBackupCron();
});