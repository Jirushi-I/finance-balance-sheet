# This is a light Obsidian plugin I made for a volunteering project. It has a limited scope, but some leeway for expansion.


## Finance Balance Sheet

An Obsidian plugin for building finance balance sheets. Designed for petty income tracking, cash register workflows, and account-based summaries inside Obsidian markdown, but the layout and section order are customizable in source mode.

### Features

- Renders finance frontmatter-based balance sheets in preview mode
- Supports banknote and roll templates, account sync, subtotals, and totals
- Keeps finance sheets readable and printable from within Obsidian
- Includes a PDF export helper button for non-embed views

### Installation

1. Place the plugin folder into `.obsidian/plugins/finance-balance-sheet`
2. Enable the plugin from Obsidian Settings → Community plugins
3. Open a markdown file in the configured balance sheet folder

### Usage

- Create a Balance Sheet folder, and create a new note inside
OR
- Create a markdown file with the expected frontmatter structure (see below)

- The plugin will inject the rendered sheet into preview mode
- Use the built-in export button to generate a PDF from the file



### Make your custom sheet
The frontmatter supports removing, adding and reordering sections

``` YAML
---
drawer_counter:           # Renders the balance sheet


  - type: default_title   # Default title from the settings
    name: Title

  - type: default_subtitle       # Default subtitle from the settings
    name: Subtitle

  - type: date            # Adds the date (required in file name YYYY-MM-DD)
    name: "Date: "

  - type: default_sectiontitle   # Adds a table title from settings
    name: Section Title


  - type: title           # Add a title using the name property instead
    name: "My Other Organisation"

  - type: subtitle        # Add a subtitle (name:)
    name: "Second Address"

  - type: sectiontitle    # Adds a table title (name:)
    name: "Cash Register #1"
  

  - type: template_bns    # Displays a row of bills
    name: Banknotes
    qtys:
      - 0
      - 0
      - 0
      - 0
      - 0
    subtotal: true

  - type: template_rolls  # Displays coin rolls
    name: Rolls           # (CAD only, TODO: more currencies and formats)    
    qtys:
      - 0
      - 0
      - 0
      - 0
      - 0
    subtotal: true

                          # TODO: Single coins

  - type: account_sync    # No display, only consolidates values into an account
    account: Cash Register 1
    folder: Income/
    includes:
      - Banknotes
      - Rolls

  - type: accounts_insert  # Displays an account table, in this case, Extra Income
    name: Additional
    folder: Income/
    rows:
      -
        account:
        desc:
        amount: 0
    subtotal: true

  - type: total           # Consolidates subtotals into a total
    name: Income Breakdown
    includes:
      - Banknotes
      - Rolls
      - Additional

  - type: accounts_insert # Displays an account table, in this case, Expenses
    name: Expenses
    folder: Expenses/
    rows:
      -
        account:
        desc:
        amount: 0
    subtotal: false

  - type: total           # Displays a subtotal as a total
    name: Expenses Breakdown
    includes:
      - Expenses
  - type: matrix          # Displays an operation table for income and expenses
    name: Revenue
    items:
      -
        type: set
        name: Income Breakdown
        includes:
          - Income Breakdown
      -
        type: add
        name: Other Cash Register
        includes:
          - "Cash Register #2"
      -
        type: subtract
        name: Expenses Breakdown
        includes:
          - Expenses Breakdown
---
```