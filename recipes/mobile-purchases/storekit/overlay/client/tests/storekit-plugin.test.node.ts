// Runs in the jest node project only (the `.node.ts` suffix).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const { configureStoreKit, updateScheme } = require("../plugins/with-storekit.cjs");
// The Xcode project library that Expo's config plugins use. Expo installs it.
const xcode = require("xcode");
const catalog = readFileSync(path.join(__dirname, "../storekit/Products.storekit"), "utf8");

test("prebuild copies the catalog, adds one file reference and configures the shared run scheme", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "storekit-plugin-"));
  try {
    const ios = path.join(root, "ios");
    const bundle = path.join(ios, "Phone.xcodeproj");
    const schemePath = path.join(bundle, "xcshareddata/xcschemes/Phone.xcscheme");
    await mkdir(path.dirname(schemePath), { recursive: true });
    await mkdir(path.join(root, "storekit"));
    await writeFile(path.join(root, "storekit/Products.storekit"), catalog);
    await writeFile(schemePath, '<Scheme><LaunchAction buildConfiguration="Debug"><BuildableProductRunnable /></LaunchAction><ArchiveAction buildConfiguration="Release" /></Scheme>');
    const project = xcode.project(path.join(bundle, "project.pbxproj"));
    project.hash = { project: { objects: {
      PBXProject: { PROJECT: { mainGroup: "MAIN" } },
      PBXGroup: { MAIN: { isa: "PBXGroup", children: [], sourceTree: '"<group>"' } },
      PBXFileReference: {},
    } } };
    const options = { projectRoot: root, platformProjectRoot: ios, projectName: "Phone", project };
    await configureStoreKit(options);
    const first = await readFile(schemePath, "utf8");
    await configureStoreKit(options);
    assert.equal(await readFile(schemePath, "utf8"), first);
    assert.equal(await readFile(path.join(ios, "Products.storekit"), "utf8"), catalog);
    assert.match(first, /<LaunchAction[^>]*>[\s\S]*<StoreKitConfigurationFileReference identifier="\.\.\/Products\.storekit">[\s\S]*<\/LaunchAction>/);
    assert.match(first, /<ArchiveAction buildConfiguration="Release" \/>/);
    const identifier = first.match(/StoreKitConfigurationFileReference identifier="([^"]+)"/)![1]!;
    assert.equal(await readFile(path.resolve(bundle, identifier), "utf8"), catalog);
    const refs = Object.values(project.hash.project.objects.PBXFileReference).filter((entry: any) => entry?.isa === "PBXFileReference");
    assert.equal(refs.length, 1);
    assert.ok(refs.every((ref: any) => !("explicitFileType" in ref)));
    assert.equal(project.hash.project.objects.PBXGroup.MAIN.children.length, 1);
    assert.equal(project.hash.project.objects.PBXBuildFile, undefined);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scheme update replaces paired and self-closing references and rejects a missing run action", () => {
  for (const reference of [
    '<StoreKitConfigurationFileReference identifier="old.storekit" />',
    '<StoreKitConfigurationFileReference identifier="old.storekit"></StoreKitConfigurationFileReference>',
  ]) {
    const result = updateScheme(`<Scheme><LaunchAction>${reference}</LaunchAction></Scheme>`);
    assert.equal((result.match(/<StoreKitConfigurationFileReference /g) ?? []).length, 1);
    assert.doesNotMatch(result, /old.storekit/);
  }
  assert.throws(() => updateScheme("<Scheme />"), /LaunchAction/);
});

test("local catalog supplies the contracted monthly subscription", () => {
  const value = JSON.parse(catalog);
  assert.equal(value.subscriptionGroups.length, 1);
  const group = value.subscriptionGroups[0];
  assert.equal(group.name, "Pilot");
  assert.equal(group.subscriptions.length, 1);
  assert.equal(group.subscriptions[0].productID, "com.example.agenticmobile.pilot.monthly");
  assert.equal(group.subscriptions[0].recurringSubscriptionPeriod, "P1M");
  assert.equal(group.subscriptions[0].type, "RecurringSubscription");
});
