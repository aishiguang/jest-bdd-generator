Feature: numbers

Scenario Outline: numbers
  Given a number <a>

Examples:
| a |
| 1 |
| -2 |
| 0.5 |
| 20 |

Scenario: the number 1
  Given a number 1
