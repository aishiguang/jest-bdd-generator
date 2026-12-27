Feature: TestGeneration page

  Developers paste their tests and a feature file into the page, and copy the result back. Websites compile the page
  for older browsers, and can do it in a way that spreads only arrays, as Docusaurus does.

Scenario Outline: the buttons on a website
    Given a website that spreads only arrays, and the page with tests and a feature file
    When clicking <button>
    Then the result has <text>
Examples:
    | button                                                       | text                            |
    | "View DEFINED STEPS"                                         | "expect(num + 1).toBe(result)"  |
    | "Generate comments of test code from DEFINED STEPS"          | "//@Then the result is <result>" |
    | "Generate test code from Gherkin Document and DEFINED STEPS" | "num: 2, result: 3"             |
    | "Generate Gherkin from DEFINED STEPS"                        | "\|    num     \|  result    \|" |

Scenario: pasting an updated feature file
    Given the tests of a developer, and a feature file with new examples and a new scenario
    When pasting both into the page, and generating the test code
    Then the result is the same as the one of genTest
