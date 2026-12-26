Feature: jbgen, the short name of jest-bdd-generator

Scenario: forward a command to a jest-bdd-generator before 1.0
  Given a project that has jest-bdd-generator with only the gen-* commands
  When running jbgen <command> with options
  Then <bin> runs with the same options
  And jbgen exits with the exit code of that command
Examples:
  | command    | bin            |
  | "report"   | "gen-report"   |
  | "test"     | "gen-test"     |
  | "doc"      | "gen-doc"      |
  | "comments" | "gen-comments" |

Scenario: forward everything to jest-bdd-generator 1.0 and later
  Given a project that has jest-bdd-generator with its own jbgen command
  When running jbgen with <args>
  Then the jbgen command of jest-bdd-generator runs with <args>
  And jbgen exits with the exit code of that command
Examples:
  | args                              |
  | ["report", "pathOutput=./a.html"] |
  | ["report", "--help"]              |
  | ["--help"]                        |
  | ["unknown"]                       |
  | []                                |

Scenario: the jest-bdd-generator of the project wins
  Given a project that has its own jest-bdd-generator
  When running jbgen report in <folder> of the project
  Then the jest-bdd-generator of the project runs, not the one that came with jbgen
Examples:
  | folder         |
  | "."            |
  | "packages/app" |

Scenario: a project without jest-bdd-generator
  Given a project without jest-bdd-generator, with a feature and its tests
  When running jbgen report
  Then the jest-bdd-generator that came with jbgen writes the report

Scenario: help before 1.0
  Given a project that has jest-bdd-generator with only the gen-* commands
  When running jbgen with <args>
  Then the help shows <expected>
  And no gen-* command runs
Examples:
  | args                   | expected           |
  | ["--help"]             | "report"           |
  | ["-h"]                 | "comments"         |
  | ["report", "--help"]   | "pathFeatureInput" |
  | ["test", "-h"]         | "pathGherkinInput" |

Scenario: no command or an unknown command before 1.0
  Given a project that has jest-bdd-generator with only the gen-* commands
  When running jbgen with <args>
  Then the available commands are listed
  And jbgen exits with an error code
Examples:
  | args           |
  | []             |
  | ["unknown"]    |
  | ["toString"]   |

Scenario: a jest-bdd-generator that is too old for the command
  Given a project that has jest-bdd-generator 0.1.0, which has no gen-comments
  When running jbgen comments
  Then the message says that jest-bdd-generator 0.1.0 has no such command
  And jbgen exits with an error code
