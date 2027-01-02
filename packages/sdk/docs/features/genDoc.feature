Feature: gen-doc writes the assertions as steps

Scenario: assertion of several lines
    Given a test with an assertion of several lines, with <content>
    When calling jbgen doc and then jbgen report with its output
    Then the feature file has the assertion in one line, as <step>
    And every scenario of the tests is reported as passed
Examples:
    | content             | step                                                    |
    | "an object"         | "expect(cart).toEqual({ id: 1, items: ['a', 'b'] });"   |
    | "a chain of calls"  | "expect(cart.items).toContain('a');"                    |
    | "comments"          | "expect(cart.id).toBe(1);"                              |
    | "a template string" | "expect(`${cart.id}\\\\n  items`).toContain('items');"    |
    | "a function"        | "expect(() => { cart.id; throw new Error(); }).toThrow();" |

Scenario: assertion without an argument
    Given a test with <assertion>
    When calling jbgen doc and then jbgen report with its output
    Then the feature file has the assertion as a step
    And every scenario of the tests is reported as passed
Examples:
    | assertion                                 |
    | "expect(cart.total).toBeNull();"          |
    | "expect(cart.total).not.toBeUndefined();" |

Scenario: assertion of a promise
    Given an async test with <assertion>
    When calling jbgen doc and then jbgen report with its output
    Then the feature file has the assertion as a step
    And every scenario of the tests is reported as passed
Examples:
    | assertion                                              |
    | "await expect(load()).resolves.toBe(1);"               |
    | "await expect(load()).resolves.not.toBeNull();"        |
    | "return expect(load()).resolves.toBe(1);"              |

Scenario: only one of the assertions fails
    Given an async test where the second assertion fails, with <assertions>
    When calling jbgen doc and then jbgen report with its output
    Then only the second assertion is reported as failed
    And the command should exit with an error code
Examples:
    | assertions                                                                        |
    | "await expect(load()).resolves.toBe(1); await expect(load()).resolves.toBe(2);"   |
    | "expect(cart.id).toBe(1); expect(cart.id).toBe(2);"                               |

Scenario: expression of several lines in the examples
    Given an example with an object of several lines and a comment
    When calling jbgen doc and then jbgen report with its output
    Then the feature file has the object in one line, without the comment
    And every scenario of the tests is reported as passed

Scenario: feature file that would not be valid
    Given a tests file with two features, which Gherkin does not allow, and a written feature file
    When calling jbgen doc
    Then the feature file is not overwritten
    And a short message says that the file has 2 describe() blocks and a feature file can only have one Feature
    And the command should exit with an error code

Scenario: describe() inside of another one
    Given a tests file with a describe() inside of another one, and a written feature file
    When calling jbgen doc
    Then the feature file is not overwritten
    And a short message says that the file has 2 describe() blocks and a feature file can only have one Feature
    And the command should exit with an error code

Scenario: new feature file that is not valid
    Given a tests file with two features, which Gherkin does not allow, and no feature file
    When calling jbgen doc
    Then the feature file is written with a warning
