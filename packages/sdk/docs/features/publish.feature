Feature: publish to npm automatically

Scenario: the workflow is safe to run on every merge
  Given the publish workflow in .github/workflows/publish.yaml
  Then it runs on every push to main and can also be started by hand
  And only one release runs at a time, and a running release is never cancelled
  And no npm token is stored or used
  And only the job that uploads to npm can ask npm for a login

Scenario: publish when a change note is pending
  Given main has a <bump> change note
  When the publish workflow runs
  Then the <bump> version is published to npm once
  And main has the new version, the changelog and no change notes left
  And the released commit is tagged
Examples:
  | bump    |
  | "patch" |
  | "major" |

Scenario: skip publishing when there is nothing to release
  Given main has <notes> change notes
  When the publish workflow runs
  Then nothing is published to npm
  And the version on main does not change
Examples:
  | notes  |
  | "no"   |
  | "none" |

Scenario: recover when npm refuses the upload
  Given main has a "patch" change note
  And npm refuses the upload
  When the publish workflow runs
  Then the run fails and the version is not tagged
  When npm accepts uploads again and the publish workflow runs
  Then the version that is already on main is published and tagged

Scenario: stop when npm cannot be asked for the published versions
  Given main has a "none" change note
  And npm does not answer
  When the publish workflow runs
  Then the run fails and nothing is published to npm

Scenario: another merge lands during a release
  Given main has a "patch" change note
  When another commit with a "minor" change note is merged before the version bump
  Then the release still succeeds and contains the other commit
  When the publish workflow runs for the other commit
  Then the "minor" version is published to npm

Scenario: a broken build does not release anything
  Given main has a "patch" change note
  And the sdk does not build
  When the publish workflow runs
  Then the run fails and nothing is published to npm
  And main is unchanged
