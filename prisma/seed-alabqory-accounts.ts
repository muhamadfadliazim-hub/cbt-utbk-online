import {
  SantriAccountSeed,
  createSeedPrismaClient,
  ensurePesantrenTenants,
  ensurePonpesAdmins,
  loadSeedEnv,
  seedPonpesSantriAccounts,
} from "./seed-pesantren-helper";

loadSeedEnv();

const SANTRI_AL_ABQORY: SantriAccountSeed[] = [
  { name: "AZKA HABIBURRAHMAN", gender: "L" },
  { name: "FATIHAMDI KAYSAN HADI", gender: "L" },
  { name: "MUHAMMAD HAIDAR FATHURRIZIEQ", gender: "L" },
  { name: "RAIHAN FAJAR ADZHANI", gender: "L" },
  { name: "RIDHO FATUHROHMAN", gender: "L" },
  { name: "AQILLA MUSTANIRA", gender: "P" },
  { name: "JIHAN FAIRUZ RAMADHANI", gender: "P" },
  { name: "NASSYIFA NURUL FATHONAH", gender: "P" },
  { name: "SITI JELIKA CHAERUNNISA", gender: "P" },
  { name: "RIVALDY NABIL ATMADIMADJA", gender: "L" },
  { name: "MELSA ZUHRIYAH AL-RAFIFAH", gender: "P" },
  { name: "AHMAD WAFI HIBATULLAH", gender: "L" },
  { name: "HUSEIN AKHBAR NASRULLOH", gender: "L" },
  { name: "MUHAMMAD AL FATIH", gender: "L" },
  { name: "MUHAMMAD YUSUF SANTOSO", gender: "L" },
  { name: "KHAYYIRAH TRISYIFA FIRMANSYAH PUTRI", gender: "P" },
  { name: "MADINA AL ROFI", gender: "P" },
  { name: "TSABITA AFNAN JANNATI", gender: "P" },
  { name: "AZZAM ABDULLAH", gender: "L" },
  { name: "MASHDARUL ILMI MUBAROK", gender: "L" },
  { name: "MUHAMMAD HAFIDZ ABDURRAHMAN", gender: "L" },
  { name: "MUHAMMAD HANIF ARROSYAD", gender: "L" },
  { name: "MUHAMMAD SHONHAJI", gender: "L" },
  { name: "ZIYAN AHMAD HANIN", gender: "L" },
  { name: "AFIFAH KAMILA ISTIQOMAH", gender: "P" },
  { name: "AISAH TABRINA", gender: "P" },
  { name: "AISYATUL HUMAYRA", gender: "P" },
  { name: "ASHIMA DINILLAH HAFID", gender: "P" },
  { name: "AUSHOFANY JIHANA", gender: "P" },
  { name: "FATHIA ZAHIRATU BILQIS", gender: "P" },
  { name: "FIDA SALMA", gender: "P" },
  { name: "NUR IZZATUL ALIYAH", gender: "P" },
  { name: "RAJWA AQILAH FATIHATUN NA'IMAH", gender: "P" },
  { name: "SHIFNY NAADIYA AFILLAH", gender: "P" },
];

const { prisma, pool } = createSeedPrismaClient();

async function main() {
  // 1. Ensure only the 2 official pesantren tenants exist cleanly with updated adminEmail
  await ensurePesantrenTenants(prisma);

  // 2. Create standalone Admin accounts for each Ponpes (terisolasi per managedPesantrenId)
  const admins = await ensurePonpesAdmins(prisma);

  // 3. Remove legacy placeholder dummy santri (*.santri@az.cbt) from Al Abqory
  await prisma.baznasSantri.deleteMany({
    where: {
      pesantrenId: "pesantren-1",
      emailLogin: { endsWith: ".santri@az.cbt" },
    },
  });

  // 4. Upsert 34 standalone individual santri accounts (User + BaznasSantri)
  const credentialsReport = await seedPonpesSantriAccounts(prisma, {
    pesantrenId: "pesantren-1",
    schoolName: "Pondok Pesantren Al Abqory",
    emailDomain: "alabqory.az.cbt",
    passwordPrefix: "ABQ",
    userIdPrefix: "usr_abqory_",
    santriIdPrefix: "bsb_abqory_",
    nisnPrefix: "202601",
    santriList: SANTRI_AL_ABQORY,
  });

  const [dbUsersAlAbqory, dbSantriAlAbqory, dbAdmins] = await Promise.all([
    prisma.user.count({ where: { pesantrenId: "pesantren-1", role: "STUDENT" } }),
    prisma.baznasSantri.count({ where: { pesantrenId: "pesantren-1" } }),
    prisma.user.findMany({
      where: { role: "ADMIN", managedPesantrenId: { not: null } },
      select: { id: true, email: true, managedPesantrenId: true, schoolName: true },
      orderBy: { managedPesantrenId: "asc" },
    }),
  ]);

  console.log("=== AKUN ADMIN PONPES (BERDIRI SENDIRI PER PESANTREN) ===");
  for (const adm of admins) {
    console.log(`${adm.schoolName} | Email: ${adm.email} | Password: ${adm.password}`);
  }
  console.log("DB Admins Verified:", JSON.stringify(dbAdmins));
  console.log(`DB Al Abqory Counts -> User(STUDENT): ${dbUsersAlAbqory}, BaznasSantri: ${dbSantriAlAbqory}`);
  console.log("=== 34 AKUN SANTRI PONPES AL ABQORY ===");
  for (const row of credentialsReport) {
    console.log(`${String(row.no).padStart(2, "0")}. ${row.name} | ${row.email} | ${row.password}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
