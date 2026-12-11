/**
 * Loads a sample project and organization so there's something to click through locally.
 *   npm run seed
 * Safe to re-run: it skips accounts, the organization, and the project if they already exist.
 * Uses the same database as `npm run dev` (DATABASE_URL from the shell, .env.local, or .env;
 * otherwise the embedded one), and refuses hosted databases: see refuseHostedDatabase().
 */
import "./load-env";
import { eq } from "drizzle-orm";
import { auth } from "@/server/auth";
import { db, ensureDatabaseReady, getConnection } from "@/server/db";
import { describeDatabase, isLocalDatabase } from "@/server/db/connection-string";
import { organizations, projectFiles, projects, taxonomyTerms, user } from "@/server/db/schema";
import {
  acceptInvitation,
  addComment,
  addMilestone,
  addPolicyItem,
  addTask,
  createInvitation,
  createOrganization,
  createPledge,
  createProject,
  createProposal,
  createTerm,
  getPlan,
  mergeProposal,
  runPendingTranslations,
  saveRevision,
  setTaskStatus,
  submitContact,
  uploadFileContent,
  isDomainError,
  type Actor,
  type Ctx,
} from "@/server/domain";
import { getMachineTranslator } from "@/server/translation";
import { conceptRendering, lotToday, simplePdf, sitePlan } from "./sample-files";

const PASSWORD = "sample-password-123";

/**
 * The sample accounts share a password published in the README, so anyone could sign in
 * as them on a live site. Seed only the embedded database or a Postgres on this machine,
 * unless SEED_ALLOW_REMOTE=true says this hosted database is a throwaway.
 */
function refuseHostedDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url || isLocalDatabase(url) || process.env.SEED_ALLOW_REMOTE === "true") return;
  throw new Error(
    `Not seeding ${describeDatabase(url)}: the sample accounts use the published password ` +
      `"${PASSWORD}", so anyone could sign in as them. A live site doesn't need sample data.\n` +
      `To seed the embedded local database instead, run: DATABASE_URL= npm run seed\n` +
      `To seed this hosted database anyway (a throwaway Neon branch, say), run: SEED_ALLOW_REMOTE=true npm run seed`,
  );
}

async function account(name: string, email: string): Promise<Actor> {
  const [existing] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  const created = existing ?? (await auth.api.signUpEmail({ body: { name, email, password: PASSWORD } })).user;
  return { userId: created.id, name: created.name, isGuest: false, via: "web" };
}

const PLAN: Record<string, string> = {
  Summary:
    "Turn the empty lot at Maple and 5th into a small, shaded park with benches, a little free library, and a native-plant garden that neighbors help maintain.",
  "Community need":
    "The nearest park is a 20-minute walk across a busy road. In a door-to-door survey last spring, **31 of 40 households** said they would use a nearby green space at least weekly, most often with kids or dogs.",
  "Proposed solution":
    "- Six shade trees along the south edge\n- Two benches and a picnic table\n- A native-plant pollinator garden\n- A little free library built by the high school shop class",
  "Location and site":
    "A 0.2-acre lot held by the city land bank since 2019. It's flat, has street lighting on two sides, and no known contamination (soil test pending).",
  "Budget and funding":
    "| Item | Estimate |\n|---|---|\n| Trees and planting | $9,000 |\n| Benches and table | $6,500 |\n| Garden and soil | $4,000 |\n| Contingency | $3,500 |\n| **Total** | **$23,000** |\n\nWe plan to apply for a neighborhood improvement grant and match it with local pledges.",
};

/** Sample documents and images. The neighbor's photo and the agent's draft wait for review. */
async function addSampleFiles(asOwner: Ctx, asNeighbor: Ctx, slug: string) {
  try {
    await uploadFileContent(asOwner, slug, {
      filename: "concept-rendering.png",
      title: "Concept rendering",
      category: "rendering",
      description: "An early sketch: shade trees along the south edge, two benches, a pollinator garden, and the little free library by the sidewalk.",
      data: await conceptRendering(),
    });
    await uploadFileContent(asOwner, slug, {
      filename: "site-plan.png",
      title: "Site plan",
      category: "site_plan",
      description: "Plan view of the 0.2-acre lot, with 5th Street along the bottom.",
      data: await sitePlan(),
    });
    await uploadFileContent(asOwner, slug, {
      filename: "budget-estimate.pdf",
      title: "Budget estimate",
      category: "budget",
      data: simplePdf("Maple and 5th Pocket Park: budget estimate", [
        "Trees and planting: $9,000",
        "Benches and picnic table: $6,500",
        "Pollinator garden and soil: $4,000",
        "Contingency: $3,500",
        "Total: $23,000",
        "Estimates from two local nurseries and the parks department's price list, October 2026.",
      ]),
    });
    await uploadFileContent(asOwner, slug, {
      filename: "neighbor-meeting-notes.md",
      title: "Neighbor meeting notes, October",
      category: "meeting_notes",
      data: new TextEncoder().encode(
        "# Neighbor meeting, October 14\n\n14 neighbors came to the corner meeting.\n\n- Most want shade and seating first.\n- Two families offered to water new trees through the first summer.\n- Next step: ask the land bank about a side-lot lease.\n",
      ),
    });
    await uploadFileContent(asNeighbor, slug, {
      filename: "lot-from-5th-street.png",
      title: "The lot from 5th Street",
      category: "photo",
      description: "Taken on a Saturday morning in November.",
      data: await lotToday(),
    });
    await uploadFileContent({ ...asOwner, actor: { ...asOwner.actor!, via: "mcp", clientName: "Claude" } }, slug, {
      filename: "letter-to-the-land-bank.md",
      title: "Draft letter to the land bank",
      category: "permit",
      data: new TextEncoder().encode(
        "Dear Land Bank staff,\n\nOn behalf of neighbors at Maple and 5th, we'd like to request a side-lot lease for the vacant lot at the corner, to build and maintain a small public park. [TO CONFIRM: parcel number]\n\nThank you,\nSample Organizer\n",
      ),
    });
    console.log("Added sample documents and images (two are waiting for review).");
  } catch (error) {
    if (isDomainError(error) && error.code === "unavailable") {
      console.log("Skipped sample files: file storage isn't set up.");
      return;
    }
    throw error;
  }
}

/** Two detail fields everyone can use, added the way a site admin would add them. */
async function addSampleDetailFields(owner: Actor) {
  const [existing] = await db.select({ id: taxonomyTerms.id }).from(taxonomyTerms).where(eq(taxonomyTerms.key, "council-district")).limit(1);
  if (existing) return;
  const asSiteAdmin: Ctx = { db, actor: { ...owner, isSiteAdmin: true } };
  await createTerm(asSiteAdmin, {
    kind: "detail",
    label: "Council district",
    labelEs: "Distrito del concejo",
    fieldType: "select",
    options: ["1st District", "2nd District", "3rd District", "4th District", "5th District", "6th District"].join("\n"),
    position: 10,
  });
  await createTerm(asSiteAdmin, { kind: "detail", label: "Parcel number", labelEs: "Número de parcela", fieldType: "text", position: 20 });
}

/** A neighborhood association that runs a second sample project, with the neighbor as a member. */
async function addSampleOrganization(owner: Actor, neighbor: Actor) {
  const [existing] = await db.select({ slug: organizations.slug }).from(organizations).where(eq(organizations.slug, "riverside-neighbors")).limit(1);
  if (existing) return existing.slug;
  const asOwner: Ctx = { db, actor: owner };
  const organization = await createOrganization(asOwner, {
    name: "Riverside Neighbors",
    kind: "neighborhood_association",
    description: "Block captains and neighbors who meet the first Tuesday of the month at the library branch.",
    neighborhood: "Riverside",
    contactEmail: "hello@example.com",
  });
  const { token } = await createInvitation(asOwner, { organizationSlug: organization.slug }, { role: "member" });
  await acceptInvitation({ db, actor: neighbor }, token, "neighbor@example.com");
  await createProject(asOwner, {
    title: "Riverside Bus Stop Shelters",
    summary: "Benches and shade at the three busiest bus stops on Riverside Avenue, designed with the riders who wait there.",
    category: "transportation",
    stage: "planning",
    neighborhood: "Riverside",
    city: "Sample City",
    organizationId: organization.id,
  });
  console.log(`Sample organization ready: /o/${organization.slug}`);
  return organization.slug;
}

async function main() {
  refuseHostedDatabase();
  await ensureDatabaseReady();
  const owner = await account("Sample Organizer", "organizer@example.com");
  const neighbor = await account("Sample Neighbor", "neighbor@example.com");

  const asOwner: Ctx = { db, actor: owner };
  const asNeighbor: Ctx = { db, actor: neighbor };
  await addSampleDetailFields(owner);
  await addSampleOrganization(owner, neighbor);

  const [existing] = await db.select().from(projects).where(eq(projects.slug, "maple-and-5th-pocket-park")).limit(1);
  if (existing) {
    // Databases seeded before files existed get the sample files once.
    const [file] = await db.select({ id: projectFiles.id }).from(projectFiles).where(eq(projectFiles.projectId, existing.id)).limit(1);
    if (!file) await addSampleFiles(asOwner, asNeighbor, existing.slug);
    console.log("Sample project already exists: /p/maple-and-5th-pocket-park");
    return;
  }

  const project = await createProject(asOwner, {
    title: "Maple and 5th Pocket Park",
    summary: PLAN.Summary,
    category: "public_space",
    stage: "seeking_support",
    neighborhood: "Riverside",
    city: "Sample City",
    fundingGoal: 23000,
    details: { "council-district": "4th District", "parcel-number": "12-345-67-89" },
    contactPrompt: "We need people to water new trees through the first summer, and anyone with a truck on build days.",
  });
  const slug = project.slug;

  const start = await getPlan(asOwner, slug);
  await saveRevision(asOwner, slug, {
    baseRevisionId: start.revision.id,
    message: "Filled in the first draft",
    sections: start.revision.sections.map((section) => (PLAN[section.title] ? { ...section, body: PLAN[section.title] } : section)),
  });

  const draft = await getPlan(asNeighbor, slug);
  const help = draft.revision.sections.find((s) => s.title === "How to help")!;
  await createProposal(asNeighbor, slug, {
    title: "Add a monthly cleanup day",
    description: "A regular cleanup day gives volunteers an easy way to start, and shows the land bank we'll maintain the lot.",
    patches: [{ action: "update", sectionId: help.id, body: "Join the **first-Saturday cleanup**, 9–11am. Gloves and bags provided." }],
  });
  await mergeProposal(asOwner, slug, 1, { note: "Great idea, thank you!" });

  const timeline = draft.revision.sections.find((s) => s.title === "Timeline")!;
  await createProposal(asNeighbor, slug, {
    title: "Plant trees in the fall, not spring",
    description: "The extension office recommends fall planting here for better root growth.",
    patches: [{ action: "update", sectionId: timeline.id, body: "Design over the winter, build in spring, and plant trees in October." }],
  });

  const site = await addMilestone(asOwner, slug, { title: "Secure the lot", targetDate: "2027-03-01" });
  const build = await addMilestone(asOwner, slug, { title: "Build and plant", targetDate: "2027-10-15" });
  const call = await addTask(asOwner, slug, { title: "Request a lease from the land bank", milestoneId: site.id });
  await setTaskStatus(asOwner, slug, call.id, "done");
  await addTask(asOwner, slug, { title: "Order a soil test", milestoneId: site.id });
  await addTask(asOwner, slug, { title: "Get three quotes for benches", milestoneId: build.id });

  await addPolicyItem(asOwner, slug, {
    title: "Land bank side-lot lease",
    jurisdiction: "City land bank",
    status: "under_review",
    impact: "We need a lease (or purchase) before building anything on the lot.",
  });
  await addPolicyItem(asOwner, slug, {
    title: "Tree planting in the public right-of-way",
    jurisdiction: "Parks department",
    status: "proposed",
    impact: "Street trees on the north edge need a permit and an approved species list.",
  });

  await createPledge(asNeighbor, slug, { kind: "money", amount: 150 });
  await createPledge(asNeighbor, slug, { kind: "volunteer_hours", hours: 8, note: "Happy to help build the library." });
  await addComment(asNeighbor, slug, { body: "Could the library have a shelf for kids' books?" });
  await submitContact(asNeighbor, slug, {
    name: "Sample Neighbor",
    email: "neighbor@example.com",
    interests: ["volunteer", "updates"],
    message: "I live two doors down and can water the trees on weekdays.",
    preferredLanguage: "es",
    consent: true,
  });
  await addSampleFiles(asOwner, asNeighbor, slug);

  // Spanish copies of the sample projects, when an Anthropic API key is set.
  const translator = getMachineTranslator();
  if (translator) {
    const results = await runPendingTranslations(db, translator, { limit: 10 });
    console.log(`Translated ${results.length} sample project(s) into Spanish.`);
  } else {
    console.log("Spanish translations will run once ANTHROPIC_API_KEY is set (see .env.example).");
  }

  console.log(`Sample project ready: /p/${slug}`);
  console.log(`Sign in as organizer@example.com or neighbor@example.com with password "${PASSWORD}".`);
  console.log("To try the site admin console (/admin), add SITE_ADMIN_EMAILS=organizer@example.com to .env.local.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => getConnection().close());
