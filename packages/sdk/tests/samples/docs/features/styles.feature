Feature: styles

Scenario Outline: it
  Given a number <a>

Examples:
| a |
| 1 |
| 2 |

Scenario Outline: type
  Given a number <a>

Examples:
| a |
| 1 |
| 2 |

Scenario Outline: concurrent
  Given a number <a>

Examples:
| a |
| 1 |
| 2 |

Scenario: function
  Given a (round) thing

Scenario: nested
  Given a [square] thing

Scenario: in an if block
  Given a thing
  Then it is checked

Scenario: skipped
  Given a thing
