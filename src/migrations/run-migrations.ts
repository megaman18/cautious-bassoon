import dataSource from '@config/database.config';

async function run() {
  await dataSource.initialize();
  await dataSource.runMigrations();
  // eslint-disable-next-line no-console
  console.log('Migrations executed');
  await dataSource.destroy();
}

run().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});

