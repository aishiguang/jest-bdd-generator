Feature: pages of the website

  The start of the website changed in 1.0. Links to the pages from before keep working, and new readers find the first
  test, the rule for text in Examples, and the notes about updating.

Scenario Outline: links from before 1.0
    Given a link to <address> from before 1.0
    When looking for the page with this address
    Then the website still has it
Examples:
    | address                    |
    | "/"                        |
    | "/introduction/why"        |
    | "/generateTests"           |
    | "/generateReports"         |
    | "/testOracle"              |
    | "/generateComments"        |
    | "/generateGherkins"        |
    | "/demos/fullImplement"     |
    | "/demos/generateTests"     |
    | "/demos/generateComments"  |
    | "/demos/oracleNumber"      |
    | "/demos/oracleIntl"        |

Scenario: pages in the menu
    Given all pages of the website
    When reading the menu
    Then it has every page once

Scenario Outline: text in Examples needs quotes
    Given the page <address>, where a reader sees Examples for the first time
    When looking for a warning about quotes
    Then the page has one, with a link to the rule
Examples:
    | address                    |
    | "/"                        |
    | "/introduction/firstTest"  |
    | "/introduction/comparison" |

Scenario: notes about updating
    Given the notes about updating from 0.3 in the README of the package
    When comparing them with the page about updating
    Then both have the same points
