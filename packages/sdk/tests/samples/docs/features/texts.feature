Feature: texts

Scenario: special characters
  Given a (round) bracket, a [square] one and a {curly} one
  When 50% of $5 is N / 3 + 2 * x^2?
  And a path C:\temp or a/b
  * a <tag> without examples
  But "quotes" and 'quotes' stay

Scenario Outline: single quotes and backslashes
    Given a text <text>
    Then it has <count> characters
Examples:
    | text            | count |
    | 'it\'s'         | 4     |
    | 'a \\\\ b'      | 5     |
    | 'a\\nb'         | 3     |
    | '"a \\\\\| b"'  | 0     |
