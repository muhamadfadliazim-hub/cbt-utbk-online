import {
  SantriAccountSeed,
  createSeedPrismaClient,
  ensurePesantrenTenants,
  ensurePonpesAdmins,
  loadSeedEnv,
  seedPonpesSantriAccounts,
} from "./seed-pesantren-helper";

loadSeedEnv();

const SANTRI_NURUL_BANTANIY: SantriAccountSeed[] = [
  { name: "ALETTA VEGA LOCITA", gender: "P" },
  { name: "ARKAM MAWLA KADHAFI", gender: "L" },
  { name: "HANA APRILIA JASMINE", gender: "P" },
  { name: "JENAL ABIDIN", gender: "L" },
  { name: "NENG AMRIAH", gender: "P" },
  { name: "PUTRI SRI ALIFAH", gender: "P" },
  { name: "RAMAISYA NUR FATIN", gender: "P" },
  { name: "RAUDATUL UYUN", gender: "P" },
  { name: "SYABIRA KHAERUNNISA", gender: "P" },
  { name: "VIKA PUTRI ARIFYANI", gender: "P" },
];

const { prisma, pool } = createSeedPrismaClient();

async function main() {
  await ensurePesantrenTenants(prisma);
  const admins = await ensurePonpesAdmins(prisma);

  const credentialsReport = await seedPonpesSantriAccounts(prisma, {
    pesantrenId: "pesantren-2",
    schoolName: "Pondok Pesantren Nurul Bantaniy",
    emailDomain: "nurulbantaniy.az.cbt",
    passwordPrefix: "BNT",
    userIdPrefix: "usr_bantaniy_",
    santriIdPrefix: "bsb_bantaniy_",
    nisnPrefix: "202602",
    santriList: SANTRI_NURUL_BANTANIY,
  });

  const [dbUsersNurulBantaniy, dbSantriNurulBantaniy] = await Promise.all([
    prisma.user.count({ where: { pesantrenId: "pesantren-2", role: "STUDENT" } }),
    prisma.baznasSantri.count({ where: { pesantrenId: "pesantren-2" } }),
  ]);

  const adminNurulBantaniy = admins.find((a) => a.pesantrenId === "pesantren-2");
  if (adminNurulBantaniy) {
    console.log("=== AKUN ADMIN PONPES NURUL BANTANIY ===");
    console.log(`${adminNurulBantaniy.schoolName} | Email: ${adminNurulBantaniy.email} | Password: ${adminNurulBantaniy.password}`);
  }
  console.log(
    `DB Nurul Bantaniy Counts -> User(STUDENT): ${dbUsersNurulBantaniy}, BaznasSantri: ${dbSantriNurulBantaniy}`
  );
  console.log("=== 10 AKUN SANTRI PONPES NURUL BANTANIY ===");
  for (const row of credentialsReport) {
    console.log(`${String(row.no).padStart(2, "0")}. ${row.name} (${row.gender}) | ${row.email} | ${row.password}`);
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
