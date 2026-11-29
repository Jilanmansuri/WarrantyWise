import { createApp } from './app';
import { connectDatabase } from './config/clients';
import { env } from './config/env';
import { getLanIpv4Addresses } from './utils';

async function bootstrap() {
  try {
    await connectDatabase(env.mongoUri);
    console.log('Connected to MongoDB');

    const app = createApp();
    app.listen(env.port, env.host, () => {
      console.log(
        `WarrantyWise API server running on http://${env.host}:${env.port} (${env.nodeEnv})`
      );
      const lanIps = getLanIpv4Addresses();
      if (lanIps.length > 0) {
        console.log(
          `LAN IP URLs: ${lanIps.map((ip) => `http://${ip}:${env.port}/api`).join(', ')}`
        );
      }
      console.log(`Document storage provider: ${env.storageProvider}`);
    });
  } catch (error) {
    console.error('Failed to start WarrantyWise server:', error);
    process.exit(1);
  }
}

bootstrap();
