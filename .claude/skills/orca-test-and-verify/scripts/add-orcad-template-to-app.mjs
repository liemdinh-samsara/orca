// Adds the locally built orcad template to a packaged Orca.app, stamps the app version, signs its
// Mach-O files, reseals its manifest and verifies the shipped bytes for the targets it carries.
//   node add-orcad-template-to-app.mjs <Orca.app> <templateDir> <signIdentity> <target,target> [version]
// Why after electron-builder: its afterPack verifies the full release matrix, which includes
// Windows and musl slots a Mac cannot build. The ripgrep/browser compaction afterPack also does is
// skipped for the same reason; it only saves space.
import { execFileSync } from 'node:child_process'
import { cpSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const [appPath, templateDir, identity, targetList, version] = process.argv.slice(2)
const repo = resolve(import.meta.dirname, '../../../..')
const require = createRequire(import.meta.url)
const {
  ORCAD_TEMPLATE_RESOURCE_DIR,
  findOrcadTemplateMachOFiles,
  orcadTemplateMacEntitlements,
  resealOrcadTemplateManifest,
  stampPackagedOrcadTemplateVersion
} = require(join(repo, 'config/scripts/orcad-distribution/template/packaged-orcad-template.cjs'))
const { verifyPackagedOrcadTemplate } = require(
  join(repo, 'config/scripts/orcad-distribution/template/verify-packaged-orcad-template.cjs')
)

const resources = join(appPath, 'Contents', 'Resources')
const destination = join(resources, ORCAD_TEMPLATE_RESOURCE_DIR)
const appEntitlements = join(repo, 'resources/build/entitlements.mac.plist')
rmSync(destination, { recursive: true, force: true })
cpSync(templateDir, destination, { recursive: true, verbatimSymlinks: true })
// Why: remote orcad reports this version to the desktop, so it must match the packaged app.
stampPackagedOrcadTemplateVersion(destination, version)
const machO = findOrcadTemplateMachOFiles(destination)
for (const path of machO) {
  const binary = join(destination, ...path.split('/'))
  const entitlements = orcadTemplateMacEntitlements(binary, appEntitlements)
  execFileSync(
    'codesign',
    [
      '--force',
      '--sign',
      identity,
      ...(entitlements ? ['--entitlements', entitlements] : []),
      binary
    ],
    { stdio: 'ignore' }
  )
}
resealOrcadTemplateManifest(destination, machO)
verifyPackagedOrcadTemplate(resources, targetList.split(','))
console.log(`[orcad] added server template (${targetList}) to ${appPath}`)
