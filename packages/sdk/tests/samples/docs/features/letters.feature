Feature: letters

Scenario Outline: identifiers
  Given a letter is <state>
  Then a letter is addressed

Examples:
| state |
| addressed |
| "addressed" |
| addressed.length |
