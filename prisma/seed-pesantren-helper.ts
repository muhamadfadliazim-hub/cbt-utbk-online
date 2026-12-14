import crypto from "crypto";
import dotenv from "dotenv";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, ExamType } from "@prisma/client";
import { DEFAULT_PESANTREN_SEED } from "../src/lib/baznasSeed";

const PASS_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** Loads `.env` by default, or overrides with `.env.vercel` when `--vercel` is passed. */
export function loadSeedEnv() {
  dotenv.config();
  if (process.argv.includes("--vercel")) {
    dotenv.config({ path: ".env.vercel", override: true });
  }
}

export interface SantriAccountSeed {
  name: string;
  gender: "L" | "P";
}

export interface PesantrenSeedConfig {
  pesantrenId: string;
  schoolName: string;
  emailDomain: string;
  passwordPrefix: string;
  userIdPrefix: string;
  santriIdPrefix: string;
  nisnPrefix: string;
  santriList: SantriAccountSeed[];
}

export interface SeededCredentialRow {
  no: number;
  name: string;
  email: string;
  password: string;
  gender: "L" | "P";
  nisn: string;
}

/** Creates a PrismaClient connected via pg Pool using DATABASE_URL or the local default. */
export function createSeedPrismaClient() {
  const connectionString =
    process.env.DATABASE_URL || "postgresql://muhamadfadliazim@localhost:5300/az_academy_cbt";
  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  return { prisma, pool };
}

/** Normalizes a full name into a dot-separated email local-part. */
export function makeEmailSlug(fullName: string): string {
  return fullName
    .normalize("NFKD")
    .replace(/[`'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

/** Generates a deterministic individual credential password from a prefix, index, and seed key. */
export function makeIndividualPassword(prefix: string, index: number, seedKey: string): string {
  const hash = crypto.createHash("sha256").update(`${prefix}:${index}:${seedKey}`).digest();
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += PASS_ALPHABET[hash[i] % PASS_ALPHABET.length];
  }
  return `${prefix}${String(index).padStart(2, "0")}-${code}`;
}

export const PONPES_ADMINS = [
  {
    id: "usr_admin_alabqory",
    pesantrenId: "pesantren-1",
    schoolName: "Pondok Pesantren Al Abqory",
    name: "Admin Pondok Pesantren Al Abqory",
    email: "admin.alabqory@az.cbt",
    password: makeIndividualPassword("ABQADM", 1, "alabqory-ponpes-admin"),
  },
  {
    id: "usr_admin_nurulbantaniy",
    pesantrenId: "pesantren-2",
    schoolName: "Pondok Pesantren Nurul Bantaniy",
    name: "Admin Pondok Pesantren Nurul Bantaniy",
    email: "admin.nurulbantaniy@az.cbt",
    password: makeIndividualPassword("BNTADM", 2, "nurul-bantaniy-ponpes-admin"),
  },
];

/** Ensures the official pesantren tenants exist cleanly in PostgreSQL. */
export async function ensurePesantrenTenants(prisma: PrismaClient) {
  for (const p of DEFAULT_PESANTREN_SEED) {
    await prisma.pesantren.upsert({
      where: { id: p.id },
      update: {
        namaPesantren: p.namaPesantren,
        adminEmail: p.adminEmail,
      },
      create: p,
    });
  }
}

/** Upserts standalone tenant-isolated admin accounts for each pesantren. */
export async function ensurePonpesAdmins(prisma: PrismaClient) {
  for (const adm of PONPES_ADMINS) {
    await prisma.user.upsert({
      where: { email: adm.email },
      update: {
        name: adm.name,
        password: adm.password,
        role: "ADMIN",
        isApproved: true,
        isPremium: true,
        pesantrenId: adm.pesantrenId,
        managedPesantrenId: adm.pesantrenId,
        schoolName: adm.schoolName,
        allowedExamTypes: [ExamType.SNBT, ExamType.TKA_SD, ExamType.TKA_SMP, ExamType.TKA_SMA],
      },
      create: {
        id: adm.id,
        name: adm.name,
        email: adm.email,
        password: adm.password,
        role: "ADMIN",
        isApproved: true,
        isPremium: true,
        pesantrenId: adm.pesantrenId,
        managedPesantrenId: adm.pesantrenId,
        schoolName: adm.schoolName,
        allowedExamTypes: [ExamType.SNBT, ExamType.TKA_SD, ExamType.TKA_SMP, ExamType.TKA_SMA],
      },
    });
  }
  return PONPES_ADMINS;
}

/** Upserts standalone User + BaznasSantri records for a pesantren's santri roster. */
export async function seedPonpesSantriAccounts(
  prisma: PrismaClient,
  config: PesantrenSeedConfig
): Promise<SeededCredentialRow[]> {
  const usedEmails = new Set<string>();
  const credentialsReport: SeededCredentialRow[] = [];

  for (let i = 0; i < config.santriList.length; i++) {
    const no = i + 1;
    const item = config.santriList[i];
    const baseSlug = makeEmailSlug(item.name);
    let email = `${baseSlug}@${config.emailDomain}`;
    if (usedEmails.has(email)) {
      email = `${baseSlug}.${no}@${config.emailDomain}`;
    }
    usedEmails.add(email);

    const password = makeIndividualPassword(config.passwordPrefix, no, item.name);
    const paddedNo = String(no).padStart(2, "0");
    const userId = `${config.userIdPrefix}${paddedNo}`;
    const santriId = `${config.santriIdPrefix}${paddedNo}`;
    const nisn = `${config.nisnPrefix}${String(no).padStart(4, "0")}`;

    await prisma.user.upsert({
      where: { email },
      update: {
        name: item.name,
        password,
        role: "STUDENT",
        isApproved: true,
        isPremium: true,
        pesantrenId: config.pesantrenId,
        managedPesantrenId: null,
        schoolName: config.schoolName,
        allowedExamTypes: [ExamType.SNBT, ExamType.TKA_SMA],
      },
      create: {
        id: userId,
        name: item.name,
        email,
        password,
        role: "STUDENT",
        isApproved: true,
        isPremium: true,
        pesantrenId: config.pesantrenId,
        managedPesantrenId: null,
        schoolName: config.schoolName,
        allowedExamTypes: [ExamType.SNBT, ExamType.TKA_SMA],
      },
    });

    await prisma.baznasSantri.upsert({
      where: { id: santriId },
      update: {
        pesantrenId: config.pesantrenId,
        name: item.name,
        nisn,
        gender: item.gender,
        kelas: "XII",
        emailLogin: email,
        passwordLogin: password,
      },
      create: {
        id: santriId,
        pesantrenId: config.pesantrenId,
        name: item.name,
        nisn,
        gender: item.gender,
        kelas: "XII",
        asnaf: "MISKIN",
        hafalanJuz: 0,
        prestasi: "",
        targetUniv1: "",
        targetMajor1: "",
        targetUniv2: "",
        targetMajor2: "",
        tryoutScores: "[]",
        averageScore: 0,
        statusKelulusan: "BELUM_DIUMUMKAN",
        emailLogin: email,
        passwordLogin: password,
      },
    });

    credentialsReport.push({ no, name: item.name, email, password, gender: item.gender, nisn });
  }

  return credentialsReport;
}
