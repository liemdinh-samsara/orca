import type { AppState } from '../types'
import type { Project, ProjectHostSetup } from '../../../../shared/project/project-types'
import type { Repo } from '../../../../shared/repository/repo-types'
import { getRepoExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { upsertProjectKeepingLocalName } from '../../../../shared/project/catalog/project-compatibility-merge'
import { repoMatchesHostIdentity } from '../repos/repo-host-identity'
import { isSameProjectHostSetup, upsertProjectHostSetup } from './project-host-routing'

export function upsertSetupRepo(repos: readonly Repo[], repo: Repo): Repo[] {
  const hostId = getRepoExecutionHostId(repo)
  const matches = (entry: Repo): boolean => repoMatchesHostIdentity(entry, repo.id, hostId)
  return repos.some(matches)
    ? repos.map((entry) => (matches(entry) ? repo : entry))
    : [...repos, repo]
}

/** Upserts the repo, project and setup rows a host setup produced. */
export function mergeProjectHostSetupResult(
  s: AppState,
  result: { repo: Repo; project: Project; setup: ProjectHostSetup },
  options: { folderLink?: boolean } = {}
): Pick<AppState, 'repos' | 'projects' | 'projectHostSetups'> {
  const { repo, project, setup } = result
  const nextRepos = upsertSetupRepo(s.repos, repo)
  const nextSetups = upsertProjectHostSetup(s.projectHostSetups, setup)
  const oldId = options.folderLink
    ? s.projectHostSetups.find((entry) => isSameProjectHostSetup(entry, setup))?.projectId
    : undefined
  const projects =
    oldId && oldId !== project.id && !nextSetups.some((entry) => entry.projectId === oldId)
      ? s.projects.filter((entry) => entry.id !== oldId || entry.isStandalone)
      : s.projects
  return {
    repos: nextRepos,
    projects: upsertProjectKeepingLocalName(projects, project, nextRepos),
    projectHostSetups: nextSetups
  }
}
