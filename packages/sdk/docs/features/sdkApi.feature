Feature: the SDK does everything that the commands do

The commands only read the options of the command line, call the SDK, and print the result.

Scenario Outline: import the package in every kind of project
    Given a project that has the package installed
    When loading <entry> with require() and with import
    Then both have <name>
Examples:
    | entry                                    | name                      |
    | "jest-bdd-generator"                     | "runTests"                |
    | "jest-bdd-generator"                     | "genDoc"                  |
    | "jest-bdd-generator"                     | "genTest"                 |
    | "jest-bdd-generator"                     | "genComments"             |
    | "jest-bdd-generator"                     | "JestToGherkin"           |
    | "jest-bdd-generator"                     | "TestGenerator"           |
    | "jest-bdd-generator"                     | "TestGeneratorFromSource" |
    | "jest-bdd-generator/lib/transpiler"      | "Transpile"               |
    | "jest-bdd-generator/lib/jest-to-gherkin" | "JestToGherkin"           |
    | "jest-bdd-generator/lib/gherkin-to-test" | "TestGeneratorFromSource" |
    | "jest-bdd-generator/UI/TestGeneration"   | "TestGeneration"          |
    | "jest-bdd-generator/UI/TestOracle"       | "TestOracle"              |
    | "jest-bdd-generator/UI/TestStory"        | "TestStory"               |

Scenario Outline: TypeScript finds the types
    Given a project with "moduleResolution" <moduleResolution>
    When compiling a file that imports each entry of the package
    Then the only error is the wrong type in that file
Examples:
    | moduleResolution |
    | "node"           |
    | "node16"         |

Scenario: the documentation imports entries that exist
    Given the README and the documents of the website
    When reading the names and the entries that their examples import
    Then the package has all of them

Scenario: generate tests in a browser without HTTPS
    Given an environment without crypto.randomUUID
    When generating tests with TestGeneratorFromSource
    Then the tests have the scenario

Scenario Outline: runTests does not accept a missing path
    Given a project with a feature and its tests
    When calling runTests with a missing <option>
    Then it throws an error with the path
Examples:
    | option             |
    | "pathFeatureInput" |
    | "pathTestsInput"   |

Scenario: runTests finds the tests by the path rules
    Given a feature with a series and a folder of tests
    When calling runTests without options
    Then all the scenarios pass and the report is in ./docs/reports

Scenario: call runTests again after the code changes
    Given a script that calls runTests, makes a test fail, and calls runTests again
    When running the script
    Then the first call resolves to true, and the second one to false
    And no step is undefined

Scenario: call runTests for one feature after the other
    Given two features with their own tests
    When one process calls runTests for each of them
    Then both calls resolve to true, and have only the scenarios of their feature

Scenario: call runTests before the last call has ended
    Given two features, where only the tests of the first one fail
    When one process calls runTests for both at the same time
    Then the first call resolves to false, and the second one to true
    And no step is undefined

Scenario Outline: the SDK and the command have the same result
    Given two copies of a project with a tree of features and tests
    When calling <method> in one copy and <command> in the other one, with <options>
    Then both copies have the same files
Examples:
    | method        | command        | options                                                            |
    | "genDoc"      | "gen-doc"      | {"pathTestsInput": "./tests"}                                      |
    | "genDoc"      | "gen-doc"      | {"pathTestsInput": "./tests/math", "pathOutput": "./out/"}         |
    | "genTest"     | "gen-test"     | {"pathGherkinInput": "./docs/features"}                            |
    | "genTest"     | "gen-test"     | {"pathGherkinInput": "./docs/features", "pathOutput": "./out/"}    |
    | "genComments" | "gen-comments" | {"pathTestsInput": "./tests", "pathOutput": "./out/"}              |

Scenario: the SDK returns the generated code
    Given a tests file
    When calling genComments without pathOutput
    Then the result has the code and the path of the tests, and nothing is written

Scenario: genTest reuses all the tests files of a feature
    Given a feature where one scenario of the series has no test
    When calling genTest with the feature
    Then only the scenario without a test is generated

Scenario: the SDK returns the warnings
    Given a tests file with a syntax error
    When calling genComments, and transpiling the same code with JestToGherkin
    Then both have the position of the syntax error
    And genComments prints nothing

Scenario: a file that fails does not stop the other ones
    Given a folder with a tests file without tests and a valid one
    When calling genDoc with the folder
    Then it throws an error that names the first file
    And the error has the result of the valid file, which is written
