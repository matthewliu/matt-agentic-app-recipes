const fs = require("node:fs/promises");
const path = require("node:path");
const { withXcodeProject } = require("expo/config-plugins");

const FILE = "Products.storekit";

function updateScheme(xml) {
  if (!/<LaunchAction\b[^>]*>[\s\S]*?<\/LaunchAction>/.test(xml)) {
    throw new Error("StoreKit testing requires a shared scheme with a LaunchAction.");
  }
  return xml.replace(/(<LaunchAction\b[^>]*>)([\s\S]*?)(<\/LaunchAction>)/, (_match, open, body, close) => {
    const cleaned = body.replace(/\s*<StoreKitConfigurationFileReference\b[^>]*(?:\/>|>[\s\S]*?<\/StoreKitConfigurationFileReference>)/g, "").trimEnd();
    // Xcode resolves this path from the .xcodeproj bundle, not the scheme folder.
    return `${open}${cleaned}\n      <StoreKitConfigurationFileReference identifier="../${FILE}">\n      </StoreKitConfigurationFileReference>\n   ${close}`;
  });
}

async function configureStoreKit({ projectRoot, platformProjectRoot, projectName, project }) {
  const schemePath = path.join(platformProjectRoot, `${projectName}.xcodeproj`, "xcshareddata", "xcschemes", `${projectName}.xcscheme`);
  const scheme = updateScheme(await fs.readFile(schemePath, "utf8"));
  await fs.copyFile(path.join(projectRoot, "storekit", FILE), path.join(platformProjectRoot, FILE));
  // A file reference allows editing in Xcode. Do not bundle the test catalog in the app.
  project.addFile(FILE, project.getFirstProject().firstProject.mainGroup, { lastKnownFileType: "text" });
  // node-xcode emits an undefined explicitFileType for a new file reference.
  for (const ref of Object.values(project.pbxFileReferenceSection())) {
    if (ref && typeof ref === "object" && ref.path === `"${FILE}"`) delete ref.explicitFileType;
  }
  await fs.writeFile(schemePath, scheme);
}

module.exports = function withStoreKit(config) {
  return withXcodeProject(config, async config => {
    await configureStoreKit({ ...config.modRequest, project: config.modResults });
    return config;
  });
};
module.exports.configureStoreKit = configureStoreKit;
module.exports.updateScheme = updateScheme;
