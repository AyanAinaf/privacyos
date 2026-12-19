import 'dotenv/config';
import { prisma } from '../server/db.ts';
import { seedDatabase } from '../server/seedData.ts';

async function main() {
  await seedDatabase(prisma);
  console.log('PrivacyOS synthetic database seeded successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
