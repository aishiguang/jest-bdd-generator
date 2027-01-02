Feature: React elements in Examples

  In the examples of a .test.tsx file, a cell can also be JSX, such as <b>one</b> without quotes. It is a React element
  there, and "<b>one</b>" is still text. The cells for a .test.ts file are JavaScript or JSON only.

Scenario Outline: elements in the examples
    Given a .test.tsx file, and a feature file with the cell <cell>
    When calling jbgen testfile
    Then the generated tests have this element, and are valid
    And jbgen report runs them with this element
Examples:
    | cell                                        |
    | "<b>one</b>"                                |
    | "<br />"                                    |
    | "<>one</>"                                  |
    | "<Title text=\"one\" size={2} />"           |
    | "<p title=\"it's\">it's {1 + 1} & more</p>" |
    | "[<b key=\"1\">one</b>, \"two\"]"           |
    | "{\"a\": <i>1</i>}"                         |

Scenario Outline: the tests are not a .test.tsx file
    Given a .test.ts file, and a feature file with the cell <cell>
    When calling jbgen testfile
    Then the message has the position and the text of the cell, and names .test.tsx
    And the command should exit with an error code
Examples:
    | cell                     |
    | "<b>one</b>"             |
    | "[<b key=\"1\">one</b>]" |

Scenario Outline: cells that are not valid in a .test.tsx file
    Given a .test.tsx file, and a feature file with the cell <cell>
    When calling jbgen testfile
    Then the message has the position and the text of the cell
    And the command should exit with an error code
Examples:
    | cell               |
    | "<b>one"           |
    | "<br>"             |
    | "<b>one</i>"       |
    | "<b>1</b><b>2</b>" |
    | "hello world"      |

Scenario: no tests yet
    Given a feature file with an element, and no tests file
    When calling jbgen testfile with pathTestsInput=./tests/page.test.tsx
    Then this file is created with the element

Scenario: from the tests to the feature file and back
    Given a .test.tsx file with long elements on several lines, where only the last example fails
    When calling jbgen doc, and jbgen report with its feature file
    Then only the last example is reported as failed
    When calling jbgen testfile with the same feature file
    Then the tests are not changed

Scenario Outline: the same element in another format
    Given a feature file with the cell <cell>, and tests with the element <code>
    When calling jbgen report and jbgen testfile
    Then the scenario is reported as passed
    And the tests are not changed
Examples:
    | cell                            | code                                             |
    | "<br/>"                         | "<br />"                                         |
    | "<b title='x'>one</b>"          | "<b title=\"x\">one</b>"                         |
    | "<b title={\"x\"}>one</b>"      | "<b title=\"x\">one</b>"                         |
    | "<p>Hello <b>you</b></p>"       | "(\\n<p>\\nHello <b>you</b>\\n</p>\\n)"          |
    | "<p>Hello <b>you</b></p>"       | "(\\n<p>\\nHello{\" \"}\\n<b>you</b>\\n</p>\\n)" |
    | "<ul><li>1</li><li>2</li></ul>" | "(\\n<ul>\\n<li>1</li>\\n<li>2</li>\\n</ul>\\n)" |
    | "[<b key='1'>one</b>,<br/>]"    | "[\\n<b key=\"1\">one</b>,\\n<br />,\\n]"        |

Scenario Outline: another element
    Given a feature file with the cell <cell>, and tests with the element <code>
    When calling jbgen report
    Then the scenario is not reported as passed
Examples:
    | cell                     | code                     |
    | "<b>one</b>"             | "<b>two</b>"             |
    | "<b>a b</b>"             | "<b>ab</b>"              |
    | "<b> one</b>"            | "<b>one</b>"             |
    | "<b>one</b>"             | "<i>one</i>"             |
    | "<b title=\"x\">one</b>" | "<b title=\"y\">one</b>" |
    | "<b title=\"x\">one</b>" | "<b>one</b>"             |
    | "<b>one</b>"             | "\"<b>one</b>\""         |
    | "\"<b>one</b>\""         | "<b>one</b>"             |

Scenario: an element and its text in the same examples
    Given examples with <b>one</b> and "<b>one</b>", where only the text fails
    When calling jbgen report
    Then one scenario is reported as passed and one as failed

Scenario: an element on several lines
    Given a test with a text and an element on several lines
    When calling jbgen doc
    Then the cell has the same spaces between the words as the page
