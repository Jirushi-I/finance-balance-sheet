const DEFAULT_SETTINGS = {
    balanceSheetFolder: "Finance/Balance Sheets",
    accountsFolder: "finance/Accounts",

    defaultTitle: "Organization Name",
    defaultSubtitle: "Address, Contact, etc.",
    defaultSectionTitle: "Cash Register Counter Sheet",
    defaultPettyCashAccount: "Cash Register"
};

const { Plugin, TFile } = require("obsidian");

module.exports = class FinanceFrontmatterSheet extends Plugin {

    processing = null;

    lastFile = null;

    async onload() {

        await this.loadSettings();

        this.addSettingTab(
            new FinanceSettingTab(this.app, this)
        );
        
        this.processing = new Set();

        this.registerEvent(
            this.app.workspace.on("active-leaf-change", (leaf) => {

                const view = leaf?.view;
                const file = view?.file;

                const isValidMarkdownView = view?.getViewType?.() === "markdown" && file;
                
                if (!isValidMarkdownView) {
                    return;
                }

                const isFinance =
                    file?.path.startsWith(this.settings.balanceSheetFolder);

                const isDashboard =
                    file?.basename === "Dashboard";

                const shouldUseReadingMode =
                    isFinance || isDashboard;

                const wasFinance =
                    this.lastFile?.startsWith(this.settings.balanceSheetFolder);

                const wasDashboard =
                    this.lastFile &&
                    this.lastFile.split("/").pop().replace(/\.md$/, "") === "Dashboard";

                const wasReadingMode =
                    wasFinance || wasDashboard;

                if (wasReadingMode && !shouldUseReadingMode) {
                    this.restoreEditingMode(this.lastLeaf);
                }

                if (isFinance) {

                    if (this.processing.has(file.path)) return;

                    this.processing.add(file.path);

                    this.handleFinanceFile(file, leaf);
                } else if (isDashboard) {
                    this.forceReadingMode(leaf);
                }

                this.lastFile = file.path;
                this.lastLeaf = leaf;
            })
        );

        this.registerMarkdownPostProcessor((el, ctx) => {

            const fm = ctx.frontmatter;
            if (!fm?.drawer_counter) return;

            let root = el.querySelector(".finance-root");

            if (!root)
                root = el.createDiv("finance-root");

            root.empty();

            this.render(root, ctx);

            const isEmbed = el.closest(".internal-embed") !== null;

            if (!isEmbed) {

                const btn = root.createEl("button", {
                    text: "Export to PDF",
                    cls: "export-btn"
                });

                btn.addEventListener("click", () => {
                    //embed doesnt work, but we open the file properly anyways
                    this.app.workspace.openLinkText(ctx.sourcePath, "", false).then(() => {
                        this.app.commands.executeCommandById("workspace:export-pdf");
                    });
                });
            }
        });

        this.registerDomEvent(
            window,
            "scroll",
            () => this.updateDropdownPosition(),
            true
        );

        this.registerDomEvent(
            window,
            "resize",
            () => this.updateDropdownPosition()
        );

        this.setupPrintScaling();
    }

    async loadSettings() {
        this.settings = Object.assign(
            {},
            DEFAULT_SETTINGS,
            await this.loadData()
        );

        if (!this.settings.accountsFolder) {
            this.settings.accountsFolder = DEFAULT_SETTINGS.accountsFolder;
        }
    }

    async saveSettings() {
        await this.saveData(this.settings);
    }

    async handleFinanceFile(file, leaf) {

        try {

            // 1. ensure frontmatter FIRST
            await this.ensureFrontmatterSafe(file);

            // 2. wait for Obsidian to settle
            await new Promise(r => setTimeout(r, 200));

            // 3. force reading mode AFTER stabilization
            this.forceReadingMode(leaf);

        } finally {

            // unlock AFTER everything finishes
            setTimeout(() => {
                this.processing.delete(file.path);
            }, 500);
        }
    }

    async ensureFrontmatterSafe(file) {

        let content = await this.app.vault.read(file);

        if (content.startsWith("---"))
            return;

        const fm =
`---
drawer_counter:
  - type: default_title
    name: Title
  - type: default_subtitle
    name: Subtitle
  - type: date
    name: "Date: "
  - type: default_sectiontitle
    name: Section Title
  - type: template_bns
    name: Banknotes
    qtys:
      - 0
      - 0
      - 0
      - 0
      - 0
    subtotal: true
  - type: template_rolls
    name: Rolls
    qtys:
      - 0
      - 0
      - 0
      - 0
      - 0
    subtotal: true
  - type: account_sync
    account: ` + this.settings.defaultPettyCashAccount + `
    folder: Income/
    includes:
      - Banknotes
      - Rolls
  - type: accounts_insert
    name: Additional
    folder: Income/
    rows:
      -
        account:
        desc:
        amount: 0
    subtotal: true
  - type: total
    name: Income Breakdown
    includes:
      - Banknotes
      - Rolls
      - Additional
  - type: accounts_insert
    name: Expenses
    folder: Expenses/
    rows:
      -
        account:
        desc:
        amount: 0
    subtotal: false
  - type: total
    name: Expenses Breakdown
    includes:
      - Expenses
  - type: matrix
    name: Revenue
    items:
      -
        type: set
        name: Income Breakdown
        includes:
          - Income Breakdown
      -
        type: subtract
        name: Expenses Breakdown
        includes:
          - Expenses Breakdown
---
`               ;

        // IMPORTANT: write once only, no re-entry spam
        await this.app.vault.modify(file, fm + "\n" + content);
    }

    forceReadingMode(leaf) {

        setTimeout(() => {

            const view = leaf?.view;

            if (!view) return;

            const state = view.getState?.();

            if (state?.mode !== "preview") {

                view.setState(
                    { ...state, mode: "preview" },
                    { history: false }
                );
            }

        }, 250);
    }

    restoreEditingMode(leaf) {

        if (!leaf?.view) return;

        const state = leaf.view.getState?.();

        if (state?.mode === "preview") {

            leaf.view.setState(
                { ...state, mode: "source" },
                { history: false }
            );
        }
    }

    render(root, ctx) {

        const fm = ctx.frontmatter;
        const data = fm.drawer_counter;

        root.empty();

        root.createEl("h2", {
            text: data.title || "Finance Sheet"
        });

        const sectionDefs = {
            bns: {
                title: "Banknotes",

                mode: "fixed",
                values: [5, 10, 20, 50, 100],
                labels: ["5$", "10$", "20$", "50$", "100$"]
            },

            rolls: {
                title: "Coin Rolls",

                mode: "fixed",
                values: [2, 5, 10, 25, 50],
                labels: ["(2$/Unit) 5¢", "(5$/Unit) 10¢", "(10$/Unit) 25¢", "(25$/Unit) 1$", "(50$/Unit) 2$"]
            },
            
            additional: {
                title: "Additional",

                mode: "insert_income"
            },

            expenses: {
                title: "Expenses",

                mode: "insert_expenses"
            }
        };

        
        const sections = [];

        for (const key of Object.keys(data)) {

            const def = sectionDefs[key];

            if (!def)
                continue;

            sections.push({
                key: key,
                title: def.title,
                mode: def.mode,
                values: def.values,
                labels: def.labels
            });
        }

        sections.forEach(section => {
            if (section.mode === "fixed") {
                this.renderFixedRows(root, section, data, ctx);
            } else if (section.mode.startsWith("insert")) {
                this.renderInsertRows(root, section, data, ctx);
            }
        });
    }
    
    renderFixedRows(root, section, data, ctx) {
        const fm = ctx.frontmatter;

            const table = root.createEl("table");
            table.addClass("finance-table");

            const colgroup = table.createEl("colgroup");

            colgroup.createEl("col", { cls: "value" });
            colgroup.createEl("col", { cls: "qty" });
            colgroup.createEl("col", { cls: "total" });
            colgroup.createEl("col", { cls: "extra" });

            // header
            const head = table.createEl("tr");

            head.createEl("th", {
                text: section.title
            });

            head.createEl("th", {
                text: "Qty"
            });

            head.createEl("th", {
                text: "Amt. Total"
            });

            head.createEl("th", {
                text: ""
            });

            let subtotal = 0;

            section.labels.forEach((label, i) => {

                const value =
                    section.values[i];

                const qty =
                    data[section.key]?.[i] ?? 0;

                const total =
                    qty * value;

                subtotal += total;

                const row = table.createEl("tr");

                // LABEL (display only)
                row.createEl("td", {
                    text: label,
                });

                const qtyCell =
                    row.createEl("td");

                const input =
                    qtyCell.createEl("input", {
                        type: "number"
                    });

                input.value = qty;

                const totalCell =
                    row.createEl("td", {
                        text: `${total.toFixed(2)}$`,
                        cls: "finance-total" 
                    });
                

                // EXTRA COLUMN (important)
                const extraCell = row.createEl("td");

                input.addEventListener("change", async () => {

                    const newQty = Number(input.value || 0);

                    data[section.key][i] = newQty;

                    const newTotal =
                        newQty * value;

                    totalCell.setText(
                        `${newTotal.toFixed(2)}$`
                    );

                    await this.save(ctx.sourcePath, fm);
                });
            });

            const subtotalRow = table.createEl("tr");
            const subtotalLabel = subtotalRow.createEl("td", {
                text: "Subtotal:",
                cls: "finance-subtotal"
            });
            subtotalLabel.setAttr("colspan", "2");
            subtotalRow.createEl("td", {
                text: `${subtotal.toFixed(2)}$`,
                cls: "finance-total finance-section-total"
            });
    }

    renderInsertRows(root, section, data, ctx) {

        const fm = ctx.frontmatter;

        const table = root.createEl("table");
        table.addClass("finance-table");

        const colgroup = table.createEl("colgroup");

        colgroup.createEl("col", { cls: "account" });
        colgroup.createEl("col", { cls: "description" });
        colgroup.createEl("col", { cls: "amount" });
        colgroup.createEl("col", { cls: "remove" });

        // header
        const head = table.createEl("tr");

        head.createEl("th", {
            text: section.title
        });

        head.createEl("th", {
            text: "Description"
        });

        head.createEl("th", {
            text: "Amount"
        });

        const removeHead = head.createEl("th");

        const removeSectionBtn = removeHead.createEl("button", {
            text: `Hide "${block.name || "Section"}"`,
            cls: "hover-only-btn"
        });

        removeSectionBtn.addEventListener("click", async () => {
            const items = data[section.key] || [];

            for (const item of items) {
                if (item?.account) {
                    await this.syncAccountLinks(
                        ctx.sourcePath,
                        item.account,
                        "",
                        section.mode
                    );
                }
            }

            delete data[section.key];

            await this.save(ctx.sourcePath, fm);
            this.render(root, ctx);
        });

        if (!Array.isArray(data[section.key])) {
            data[section.key] = [{
                account: "",
                desc: "",
                amount: 0
            }];
        }

        (data[section.key]).forEach((item, i) => {
            const row = table.createEl("tr");

            const accountCell = row.createEl("td").createEl("input", { type: "text" });
            accountCell.value = item.account;

            accountCell.addEventListener("input", (e) => {
                const query = e.target.value.toLowerCase();

                const results = this.getAccountResults(query, section);

                this.showDropdown(accountCell, results);
            });

            const descCell = row.createEl("td").createEl("input", {
                type: "text",
                value: item.desc
            });

            const amountCell = row.createEl("td").createEl("input", {
                type: "text",
                cls: "finance-amount"
            });

            amountCell.value = `${(item.amount || 0).toFixed(2)}$`;

            amountCell.addEventListener("focus", () => {
                amountCell.value =
                    String(item.amount || 0);
            });

            amountCell.addEventListener("blur", async () => {

                const value =
                    Number(
                        amountCell.value
                            .replace("$", "")
                    ) || 0;

                item.amount = value;

                amountCell.value =
                    `${value}$`;

                await this.save(
                    ctx.sourcePath,
                    fm
                );
            });
            
            const removeCell = row.createEl("td");

            if (data[section.key].length > 1) {
                const removeBtn = removeCell.createEl("button", {
                    text: "Remove",
                    cls: "hover-only-btn"
                });

                removeBtn.addEventListener("click", async () => {
                    const removed = data[section.key].splice(i, 1)[0];

                    if (removed?.account) {
                        await this.syncAccountLinks(
                            ctx.sourcePath,
                            removed.account,
                            "",
                            section.mode
                        );
                    }

                    await this.save(ctx.sourcePath, fm);
                    this.render(root, ctx);
                });
            }

            accountCell.addEventListener("focus", () => {
                accountCell.dataset.last = accountCell.value;
                
                const results = this.getAccountResults(accountCell.value, section);

                this.showDropdown(accountCell, results);
            });

            accountCell.addEventListener("blur", async () => {
                const oldAccount = accountCell.dataset.last?accountCell.dataset.last.trim():"";
                const newAccount = accountCell.value?.trim();

                if (oldAccount !== newAccount) {
                    await this.syncAccountLinks(ctx.sourcePath, oldAccount, newAccount, section.mode);
                }

                console.log("Saving account change: %s -> %s", oldAccount, newAccount);

                item.account = newAccount;

                await this.save(ctx.sourcePath, fm);

                this.activeSuggest?.box.remove();
                this.activeSuggest = null;
            });

            descCell.addEventListener("change", () => {
                item.desc = descCell.value;
                this.save(ctx.sourcePath, fm);
            });
            
            amountCell.addEventListener("change", () => {
                item.amount = Number(amountCell.value);
                this.save(ctx.sourcePath, fm);
            });
        });


        const subtotalRow = table.createEl("tr");

        const addCell = subtotalRow.createEl("td", {cls: "remove-right-border"});

        const addBtn = addCell.createEl("button", {
            text: "Add Row",
            cls: "hover-only-btn"
        });

        addBtn.addEventListener("click", async () => {

            data[section.key].push({
                account: "",
                desc: "",
                amount: 0
            });

            await this.save(ctx.sourcePath, fm);

            this.render(root, ctx);
        });


        const subtotal = data[section.key].reduce((sum, item) => sum + (item.amount || 0), 0);

        const subtotalLabel = subtotalRow.createEl("td", {
            text: "Subtotal:",
            cls: "finance-subtotal remove-left-border"
        });

        subtotalRow.createEl("td", {
            text: `${subtotal.toFixed(2)}$`,
            cls: "finance-total finance-section-total"
        });

    }


    render(root, ctx) {

        const fm = ctx.frontmatter;
        const layout = this.getLayout(fm.drawer_counter);
        const index = this.getBlockIndex(layout);

        if (!Array.isArray(fm.drawer_counter)) {
            fm.drawer_counter = layout;
        }

        root.empty();

        layout.forEach(block => {
            this.renderBlock(root, block, layout, index, ctx);
        });
    }

    getLayout(drawerCounter) {

        if (Array.isArray(drawerCounter))
            return drawerCounter;

        const data = drawerCounter || {};
        const layout = [
            {
                type: "title",
                name: data.title || "Finance Sheet"
            },
            {
                type: "template_bns",
                name: "Banknotes",
                qtys: Array.isArray(data.bns) ? data.bns : [0, 0, 0, 0, 0],
                subtotal: true
            },
            {
                type: "template_rolls",
                name: "Rolls",
                qtys: Array.isArray(data.rolls) ? data.rolls : [0, 0, 0, 0, 0],
                subtotal: true
            }
        ];

        if (data.additional !== undefined) {
            layout.push({
                type: "accounts_insert",
                name: "Additional",
                folder: "Income/",
                rows: Array.isArray(data.additional) ? data.additional : [{
                    account: "",
                    desc: "",
                    amount: 0
                }],
                subtotal: true
            });
        }

        layout.push({
            type: "total",
            name: "Income Breakdown",
            includes: layout.some(block => block.name === "Additional")
                ? ["Banknotes", "Rolls", "Additional"]
                : ["Banknotes", "Rolls"]
        });

        if (data.expenses !== undefined) {
            layout.push({
                type: "accounts_insert",
                name: "Expenses",
                folder: "Expenses/",
                rows: Array.isArray(data.expenses) ? data.expenses : [{
                    account: "",
                    desc: "",
                    amount: 0
                }],
                subtotal: false
            });
            layout.push({
                type: "total",
                name: "Expenses Breakdown",
                includes: ["Expenses"]
            });
        }

        layout.push({
            type: "matrix",
            name: "Total",
            items: [
                {
                    type: "set",
                    name: "Income Breakdown",
                    includes: ["Income Breakdown"]
                },
                {
                    type: "subtract",
                    name: "Expenses Breakdown",
                    includes: ["Expenses Breakdown"]
                }
            ]
        });

        return layout;
    }

    getBlockIndex(layout) {
        const index = {};

        layout.forEach(block => {
            if (block?.name) {
                index[block.name] = block;
            }
        });

        return index;
    }

    renderBlock(root, block, layout, index, ctx) {

        switch (block.type) {

            case "title":
                return this.renderTitle(root, block.name);

            case "default_title":
                return this.renderTitle(root, this.settings.defaultTitle);
            
            
            case "date":
                return this.renderFloating(root, block.name + " " + this.extractDateFromFileName(ctx.sourcePath));
            
            
            case "subtitle":
                return this.renderSubtitle(root, block.name)

            case "default_subtitle":
                return this.renderSubtitle(root, this.settings.defaultSubtitle);

            
            case "sectiontitle":
                return this.renderSectionTitle(root, block.name)

            case "default_sectiontitle":
                return this.renderSectionTitle(root, this.settings.defaultSectionTitle)
            

            case "template_bns":
            case "template_rolls":
                return this.renderFixedRows(root, block, layout, index, ctx);

            case "account_sync":
                return this.syncConfiguredAccount(ctx.sourcePath, block);

            case "accounts_insert":
                return this.renderInsertRows(root, block, ctx);

            case "total":
                return this.renderTotal(root, block, index);

            case "matrix":
                return this.renderMatrix(root, block, index);

            default:
                return;
        }
    }

    renderTitle(root, string) {
        root.createEl("h2", {
            text: string || "Finance Sheet",
            cls: "finance-title"
        });
    }

    extractDateFromFileName(path) {
        const name = path.split("/").pop().split(".").slice(0, -1).join(".");
        const dateMatch = name.match(/(\d{4}-\d{2}-\d{2})/);
        return dateMatch ? dateMatch[1] : "";
    }

    renderFloating(root, string) {
        const container = root.createDiv("finance-floating");
        container.createEl("span", {
            text: string,
            cls: "finance-title"
        });
    }

    renderSubtitle(root, string) {
        root.createEl("h6", {
            text: string || "Address, Contact, etc.",
            cls: "finance-title"
        })
    }

    renderSectionTitle(root, string) {

        const table = root.createEl("table", {
            cls: "finance-table"
        });

        const row = table.createEl("tr");

        const cell = row.createEl("th", {
            text: string
        });

        cell.colSpan = 4;
    }


    renderFixedRows(root, block, layout, index, ctx) {
        const fm = ctx.frontmatter;
        const template = this.getFixedTemplate(block);
        const scheduleSave = this.createSaveScheduler(root);
        const table = root.createEl("table");
        table.addClass("finance-table");

        const colgroup = table.createEl("colgroup");

        colgroup.createEl("col", { cls: "value" });
        colgroup.createEl("col", { cls: "qty" });
        colgroup.createEl("col", { cls: "total" });
        colgroup.createEl("col", { cls: "extra" });

        const head = table.createEl("tr");

        head.createEl("th", {
            text: block.name || template.title
        });
        head.createEl("th", {
            text: "Qty"
        });
        head.createEl("th", {
            text: "Amt. Total"
        });
        head.createEl("th", {
            text: ""
        });

        if (!Array.isArray(block.qtys)) {
            block.qtys = template.values.map(() => 0);
        }

        let subtotal = 0;

        template.labels.forEach((label, i) => {
            const value = template.values[i];
            const qty = block.qtys?.[i] ?? 0;
            const total = qty * value;

            subtotal += total;

            const row = table.createEl("tr");

            row.createEl("td", {
                text: label,
            });

            const qtyCell = row.createEl("td");
            const input = qtyCell.createEl("input", {
                type: "number"
            });

            input.value = qty;

            const totalCell = row.createEl("td", {
                text: `${total.toFixed(2)}$`,
                cls: "finance-total" 
            });

            row.createEl("td");

            input.addEventListener("focus", () => {
                if (Number(input.value) === 0) {
                    input.value = "";
                }
            });

            input.addEventListener("blur", async () => {
                const newQty = input.value.trim() === ""
                    ? 0
                    : Number(input.value);

                if (!Array.isArray(block.qtys)) {
                    block.qtys = [];
                }

                block.qtys[i] = newQty;

                input.value = newQty === 0 ? "0" : String(newQty);

                const newTotal = newQty * value;
                totalCell.setText(`${newTotal.toFixed(2)}$`);

                scheduleSave(async () => {
                    await this.save(ctx.sourcePath, fm);
                    await this.syncLayoutAccounts(ctx.sourcePath, layout);
                });
            });
        });

        if (block.subtotal !== false) {
            const subtotalRow = table.createEl("tr");
            const subtotalLabel = subtotalRow.createEl("td", {
                text: "Subtotal:",
                cls: "finance-subtotal"
            });
            subtotalLabel.setAttr("colspan", "2");
            subtotalRow.createEl("td", {
                text: `${subtotal.toFixed(2)}$`,
                cls: "finance-total finance-section-total"
            });
        }
    }

    getFixedTemplate(block) {
        if (block.type === "template_rolls") {
            return {
                title: "Rolls",
                values: [2, 5, 10, 25, 50],
                labels: ["(2$/Unit) 5¢", "(5$/Unit) 10¢", "(10$/Unit) 25¢", "(25$/Unit) 1$", "(50$/Unit) 2$"]
            };
        }

        return {
            title: "Banknotes",
            values: [5, 10, 20, 50, 100],
            labels: ["5$", "10$", "20$", "50$", "100$"]
        };
    }

    renderHiddenInsertRows(root, block, ctx) {

        const fm = ctx.frontmatter;

        const table = root.createEl("table");
        table.addClass("finance-table");
        table.addClass("finance-hidden-table");

        const row = table.createEl("tr");
        row.addClass("finance-borderless-row");

        const cell = row.createEl("td");
        cell.colSpan = 4;

        const showBtn = cell.createEl("button", {
            text: `Show "${block.name || "Section"}"`,
            cls: "hover-only-btn"
        });

        showBtn.addEventListener("click", async () => {
            block.rows = [{
                account: "",
                desc: "",
                amount: 0
            }];

            await this.save(ctx.sourcePath, fm);
            this.render(root, ctx);
        });
    }

    createSaveScheduler(root) {
        let timer = null;

        return (action) => {
            clearTimeout(timer);
            timer = window.setTimeout(async () => {
                if (root.contains(document.activeElement)) return;
                await action();
            }, 50);
        };
    }

    renderInsertRows(root, block, ctx) {

        const fm = ctx.frontmatter;
        const scheduleSave = this.createSaveScheduler(root);

        if (!Array.isArray(block.rows)) {
            this.renderHiddenInsertRows(root, block, ctx);
            return;
        }

        const table = root.createEl("table");
        table.addClass("finance-table");

        const colgroup = table.createEl("colgroup");

        colgroup.createEl("col", { cls: "account" });
        colgroup.createEl("col", { cls: "description" });
        colgroup.createEl("col", { cls: "amount" });
        colgroup.createEl("col", { cls: "remove" });

        const head = table.createEl("tr");

        head.createEl("th", {
            text: block.name || "Accounts"
        });
        head.createEl("th", {
            text: "Description"
        });
        head.createEl("th", {
            text: "Amount"
        });

        const removeHead = head.createEl("th");
        const removeSectionBtn = removeHead.createEl("button", {
            text: `Hide ${block.name || "Section"}`,
            cls: "hover-only-btn"
        });

        const addRow = async () => {
            if (!Array.isArray(block.rows)) {
                block.rows = [];
            }

            block.rows.push({
                account: "",
                desc: "",
                amount: 0
            });

            await this.save(ctx.sourcePath, fm);
            this.render(root, ctx);
        };

        removeSectionBtn.addEventListener("click", async () => {
            const items = block.rows || [];

            for (const item of items) {
                if (item?.account) {
                    await this.syncAccountLinks(ctx.sourcePath, item.account, "", block);
                }
            }

            delete block.rows;

            await this.save(ctx.sourcePath, fm);
            this.render(root, ctx);
        });

        if (!Array.isArray(block.rows)) {
            block.rows = [{
                account: "",
                desc: "",
                amount: 0
            }];
        }

        block.rows.forEach((item, i) => {
            const row = table.createEl("tr");

            const accountCell = row.createEl("td").createEl("input", { type: "text" });
            accountCell.value = item.account || "";

            accountCell.addEventListener("input", (e) => {
                const query = e.target.value.toLowerCase();
                const results = this.getAccountResults(query, block);

                this.showDropdown(accountCell, results);
            });

            const descCell = row.createEl("td").createEl("input", {
                type: "text",
                value: item.desc || ""
            });

            const amountCell = row.createEl("td").createEl("input", {
                type: "text",
                cls: "finance-amount"
            });

            amountCell.value = `${(item.amount || 0).toFixed(2)}$`;

            amountCell.addEventListener("focus", () => {
                amountCell.value =
                    (item.amount || 0) === 0
                        ? ""
                        : String(item.amount);
            });

            amountCell.addEventListener("blur", () => {

                const value =
                    Number(amountCell.value.replace("$", "")) || 0;

                item.amount = value;

                amountCell.value = `${value.toFixed(2)}$`;

                scheduleSave(() => this.save(ctx.sourcePath, fm));
            });
            
            const removeCell = row.createEl("td");

            if (block.rows.length > 1) {
                const removeBtn = removeCell.createEl("button", {
                    text: "Remove",
                    cls: "hover-only-btn"
                });

                removeBtn.addEventListener("click", async () => {
                    const removed = block.rows.splice(i, 1)[0];

                    if (removed?.account) {
                        await this.syncAccountLinks(ctx.sourcePath, removed.account, "", block);
                    }

                    await this.save(ctx.sourcePath, fm);
                    this.render(root, ctx);
                });
            }

            accountCell.addEventListener("focus", () => {
                accountCell.dataset.last = accountCell.value;
                const results = this.getAccountResults(accountCell.value, block);

                this.showDropdown(accountCell, results);
            });

            accountCell.addEventListener("blur", () => {
                const oldAccount = accountCell.dataset.last ? accountCell.dataset.last.trim() : "";
                const newAccount = accountCell.value?.trim();

                if (oldAccount !== newAccount) {
                    this.syncAccountLinks(ctx.sourcePath, oldAccount, newAccount, block);
                }

                item.account = newAccount;

                scheduleSave(() => this.save(ctx.sourcePath, fm));

                this.activeSuggest?.box.remove();
                this.activeSuggest = null;
            });

            descCell.addEventListener("change", () => {
                item.desc = descCell.value;
                scheduleSave(() => this.save(ctx.sourcePath, fm));
            });
            
            amountCell.addEventListener("change", () => {
                item.amount = Number(amountCell.value);
                scheduleSave(() => this.save(ctx.sourcePath, fm));
            });
        });

        const subtotalRow = table.createEl("tr");
        if (block.subtotal === false) {
            subtotalRow.addClass("finance-borderless-row");
        }

        const addCell = subtotalRow.createEl("td", {cls: "remove-right-border"});
        const addBtn = addCell.createEl("button", {
            text: "Add Row",
            cls: "hover-only-btn"
        });
        addBtn.addEventListener("click", addRow);

        if (block.subtotal === false) {
            subtotalRow.createEl("td", { cls: "remove-left-border" });
            subtotalRow.createEl("td");
            subtotalRow.createEl("td");
            return;
        }

        const subtotal = this.calculateBlockTotal(block, {});
        subtotalRow.createEl("td", {
            text: "Subtotal:",
            cls: "finance-subtotal remove-left-border"
        });

        subtotalRow.createEl("td", {
            text: `${subtotal.toFixed(2)}$`,
            cls: "finance-total finance-section-total"
        });
    }

    renderTotal(root, block, index) {

        const table = root.createEl("table");
        table.addClass("finance-table");

        const colgroup = table.createEl("colgroup");

        colgroup.createEl("col", { cls: "total-label" });
        colgroup.createEl("col", { cls: "total-amount" });

        const row = table.createEl("tr");

        row.createEl("td", {
            text: block.name || "Total",
            cls: "finance-total-label finance-section-total"
        });

        row.createEl("td", {
            text: `${this.calculateIncludesTotal(block.includes, index).toFixed(2)}$`,
            cls: "finance-total finance-section-total"
        });
    }

    renderMatrix(root, block, index) {

        const table = root.createEl("table");
        table.addClass("finance-table");

        const colgroup = table.createEl("colgroup");

        colgroup.createEl("col", { cls: "matrix-label" });
        colgroup.createEl("col", { cls: "matrix-symbol" });
        colgroup.createEl("col", { cls: "matrix-amount" });

        const head = table.createEl("tr");

        head.createEl("th", {
            text: block.name || "Revenue"
        });
        head.createEl("th", {
            text: "Amount"
        }).setAttr("colspan", "2");

        const result = this.calculateMatrix(block, index);

        result.rows.forEach(item => {
            const row = table.createEl("tr");

            row.createEl("td", {
                text: item.name || item.type || "",
                cls: "finance-total-label"
            });
            row.createEl("td", {
                text: item.symbol,
                cls: "finance-matrix-symbol remove-right-border"
            });
            row.createEl("td", {
                text: `${item.displayAmount.toFixed(2)}$`,
                cls: "finance-total remove-left-border"
            });
        });

        const totalRow = table.createEl("tr");

        totalRow.createEl("td", {
            text: "Total Revenue:",
            cls: "finance-section-total"
        });
        totalRow.createEl("td", {
            cls: "remove-right-border"
        });
        totalRow.createEl("td", {
            text: `${result.total.toFixed(2)}$`,
            cls: "finance-total finance-section-total remove-left-border"
        });
    }

    calculateMatrix(block, index) {

        const rows = [];
        let total = 0;

        (block.items || []).forEach(item => {
            const amount = this.calculateIncludesTotal(item.includes, index);
            let displayAmount = amount;
            let symbol = "";

            if (item.type === "set") {
                total = amount;
            } else if (item.type === "subtract") {
                symbol = "-";
                total -= amount;
            } else {
                symbol = "+";
                total += amount;
            }

            rows.push({
                ...item,
                symbol,
                displayAmount
            });
        });

        return {
            rows,
            total
        };
    }

    calculateIncludesTotal(includes, index) {

        return (includes || []).reduce((sum, name) => {
            return sum + this.calculateBlockTotal(index[name], index);
        }, 0);
    }

    calculateBlockTotal(block, index) {

        if (!block)
            return 0;

        if (block.type === "template_bns" || block.type === "template_rolls") {
            const template = this.getFixedTemplate(block);

            return template.values.reduce((sum, value, i) => {
                return sum + ((block.qtys?.[i] || 0) * value);
            }, 0);
        }

        if (block.type === "accounts_insert") {
            return (block.rows || []).reduce((sum, item) => {
                return sum + (Number(item?.amount) || 0);
            }, 0);
        }

        if (block.type === "total") {
            return this.calculateIncludesTotal(block.includes, index);
        }

        if (block.type === "matrix") {
            return this.calculateMatrix(block, index).total;
        }

        return 0;
    }

    async syncLayoutAccounts(sourcePath, layout) {

        for (const block of layout) {
            if (block?.type === "account_sync") {
                await this.syncConfiguredAccount(sourcePath, block);
            }
        }
    }

    async syncConfiguredAccount(sourcePath, block) {

        if (!block?.account)
            return;

        await this.syncAccountLinks(sourcePath, "", block.account, block);
    }


    async save(path, fm) {

        const file = this.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) return;

        let content = await this.app.vault.read(file);

        const yaml = this.toYaml(fm);

        content = content.replace(
            /^---\n[\s\S]*?\n---/,
            `---\n${yaml}---`
        );

        await this.app.vault.modify(file, content);
    }

    toYaml(obj) {

        const scalar = (value) => {
            if (value === null || value === undefined)
                return "";

            if (typeof value === "number" || typeof value === "boolean")
                return String(value);

            const text = String(value);

            if (
                text === "" ||
                text.includes(":") ||
                text.includes("#") ||
                text.startsWith("[") ||
                text.startsWith("{") ||
                text !== text.trim()
            ) {
                return JSON.stringify(text);
            }

            return text;
        };

        const dumpValue = (value, indent) => {
            const pad = "  ".repeat(indent);

            if (Array.isArray(value)) {
                if (value.length === 0)
                    return "[]\n";

                return "\n" + value.map(item => {
                    if (item && typeof item === "object") {
                        return `${pad}-\n${dumpValue(item, indent + 1)}`;
                    }

                    return `${pad}- ${scalar(item)}\n`;
                }).join("");
            }

            if (value && typeof value === "object") {
                return Object.keys(value).map(key => {
                    const child = value[key];

                    if (child && typeof child === "object") {
                        return `${pad}${key}:${dumpValue(child, indent + 1)}`;
                    }

                    return `${pad}${key}: ${scalar(child)}\n`;
                }).join("");
            }

            return `${scalar(value)}\n`;
        };

        return dumpValue(obj, 0);
    }

    resolveAccountFolder(block) {

        const baseFolder = (this.settings.accountsFolder || DEFAULT_SETTINGS.accountsFolder)
            .replace(/^\/+|\/+$/g, "");

        if (block?.folder) {
            const folder = block.folder.replace(/^\/+|\/+$/g, "");

            if (!folder)
                return baseFolder;

            if (folder.toLowerCase().startsWith(baseFolder.toLowerCase()))
                return folder;

            return `${baseFolder}/${folder}`;
        }

        if (block?.mode === "insert_expenses")
            return `${baseFolder}/Expenses`;

        return `${baseFolder}/Income`;
    }

    getAccountResults(query, section) {

        const files = this.app.vault.getFiles();

        const folder = this.resolveAccountFolder(section);

        const base = files.filter(f =>
            f.extension === "md" &&
            f.path.startsWith(folder + "/")
        );

        if (!query || query.trim().length < 1) {
            return base.slice(0, 10);
        }

        query = query.toLowerCase();

        return base
            .filter(f =>
                f.basename.toLowerCase().includes(query)
            )
            .slice(0, 5);
    }

    async syncAccountLinks(syncPath, oldAccount, newAccount, mode) {
        const file = this.app.vault.getAbstractFileByPath(syncPath);
        if (!(file instanceof TFile)) return;

        const folder = this.resolveAccountFolder(mode);

        const getPath = (name) =>
            `${folder}/${name?.trim()}.md`;

        const link = `[[${file.basename}]]`;

        const ensureFile = async (name) => {
            const path = getPath(name);

            let file =
                this.app.vault.getAbstractFileByPath(path);

            if (!file) {
                file = await this.app.vault.create(
                    path,
`---
dates:
---
`
                );
            }

            return file;
        };

        const getDates = (content) => {
            const match = content.match(
                /^---\n([\s\S]*?)\n---/
            );

            if (!match)
                return [];

            const fm = match[1];

            const dateMatch = fm.match(
                /(?:^|\n)dates:\n((?:\s+- .*\n?)*)/
            );

            if (!dateMatch)
                return [];

            return dateMatch[1]
                .split("\n")
                .map(x => x.trim())
                .filter(x => x.startsWith("- "))
                .map(x => x.slice(2).trim())
                .map(x => x.replace(/^"(.*)"$/, "$1")); // remove existing quotes
        };

        const writeDates = async (file, dates) => {

            if (dates.length === 0) {
                await this.app.vault.delete(file);
                return;
            }

            let content =
                await this.app.vault.read(file);

            content = content.replace(
                /(dates:\n)(?:\s+-.*\n?)*/,
                "dates:\n" +
                dates.map(x => `  - "${x}"`).join("\n") +
                "\n"
            );

            await this.app.vault.modify(
                file,
                content
            );
        };

        // remove previous
        if (oldAccount && oldAccount !== newAccount) {

            const oldFile =
                this.app.vault.getAbstractFileByPath(
                    getPath(oldAccount)
                );

            if (oldFile instanceof TFile) {

                let content =
                    await this.app.vault.read(oldFile);

                let dates =
                    getDates(content);

                dates =
                    dates.filter(x => x !== link);

                await writeDates(
                    oldFile,
                    dates
                );
            }
        }

        // add new
        if (newAccount?.trim()) {

            const file =
                await ensureFile(newAccount);

            let content =
                await this.app.vault.read(file);

            let dates =
                getDates(content);

            if (!dates.includes(link)) {
                dates.push(link);
            }

            await writeDates(
                file,
                dates
            );
        }
    }

    activeSuggest = null;

    showDropdown(input, files) {

        if (this.activeSuggest) {
            this.activeSuggest.box.remove();
            this.activeSuggest = null;
        }

        if (!files.length)
            return;

        const box = document.createElement("div");
        box.className = "finance-suggest-box";

        files.forEach(file => {

            const item = document.createElement("div");

            item.className = "finance-suggest-item";
            item.textContent = file.basename;

            item.onclick = () => {

                input.value = file.basename;

                this.activeSuggest?.box.remove();
                this.activeSuggest = null;
            };

            box.appendChild(item);
        });

        document.body.appendChild(box);

        this.activeSuggest = {
            box,
            input
        };

        this.updateDropdownPosition();
    }

    updateDropdownPosition() {

        if (!this.activeSuggest)
            return;

        const { box, input } = this.activeSuggest;

        const rect = input.getBoundingClientRect();

        box.style.position = "fixed";
        box.style.left = rect.left + "px";
        box.style.top = rect.bottom + "px";
        box.style.width = rect.width + "px";
        box.style.zIndex = "99999";
    }

    setupPrintScaling() {
        const updateScale = () => {
            document.querySelectorAll('.finance-root').forEach(root => {
                const rect = root.getBoundingClientRect();
                if (!rect.width || !rect.height) {
                    root.style.removeProperty('--finance-print-scale');
                    return;
                }

                const mmToPx = 96 / 25.4;
                const pageWidth = (210 - 1) * mmToPx; // A4 width minus 10mm margins
                const pageHeight = (297 - 1) * mmToPx; // A4 height minus 10mm margins

                const widthScale = pageWidth / rect.width;
                const heightScale = pageHeight / rect.height;
                const scale = Math.min(1, widthScale, heightScale);

                root.style.setProperty('--finance-print-scale', scale.toFixed(4));
            });
        };

        const resetScale = () => {
            document.querySelectorAll('.finance-root').forEach(root => {
                root.style.removeProperty('--finance-print-scale');
            });
        };

        this.registerDomEvent(window, 'beforeprint', updateScale);
        this.registerDomEvent(window, 'afterprint', resetScale);

        const media = window.matchMedia('print');
        if (media.addEventListener) {
            media.addEventListener('change', event => {
                event.matches ? updateScale() : resetScale();
            });
        } else if (media.addListener) {
            media.addListener(event => {
                event.matches ? updateScale() : resetScale();
            });
        }
    }

    onunload() {
        this.activeSuggest?.box.remove();
        this.activeSuggest = null;
    }
};






const { PluginSettingTab, Setting } = require("obsidian");

class FinanceSettingTab extends PluginSettingTab {

    constructor(app, plugin) {
        super(app, plugin);

        this.plugin = plugin;
    }

    display() {

        const { containerEl } = this;

        containerEl.empty();

        new Setting(containerEl)
            .setName("Balance Sheet folder")
            .setDesc("Folder for balance sheets")
            .addText(text =>
                text
                    .setValue(
                        this.plugin.settings.balanceSheetFolder
                    )
                    .onChange(async value => {
                        this.plugin.settings.balanceSheetFolder = value;
                        await this.plugin.saveSettings();
                    }
            ));

        new Setting(containerEl)
            .setName("Accounts folder")
            .setDesc("Base folder for account subfolders")
            .addText(text =>
                text
                    .setValue(
                        this.plugin.settings.accountsFolder
                    )
                    .onChange(async value => {

                        this.plugin.settings.accountsFolder = value;

                        await this.plugin.saveSettings();
                    })
            );
        
        containerEl.createEl("h2", {
            text: "Default Labels"
        });
        

        new Setting(containerEl)
            .setName("Default title")
            .addText(text =>
                text
                    .setValue(this.plugin.settings.defaultTitle)
                    .onChange(async value => {
                        this.plugin.settings.defaultTitle = value;
                        await this.plugin.saveSettings();
                    })
            );

        new Setting(containerEl)
            .setName("Default subtitle")
            .addText(text =>
                text
                    .setValue(this.plugin.settings.defaultSubtitle)
                    .onChange(async value => {
                        this.plugin.settings.defaultSubtitle = value;
                        await this.plugin.saveSettings();
                    })
            );
        new Setting(containerEl)
            .setName("Default section title")
            .addText(text =>
                text
                    .setValue(this.plugin.settings.defaultSectionTitle)
                    .onChange(async value => {
                        this.plugin.settings.defaultSectionTitle = value;
                        await this.plugin.saveSettings();
                    })
            );
        
        new Setting(containerEl)
            .setName("Default account for petty cash")
            .addText(text =>
                text
                    .setValue(this.plugin.settings.defaultPettyCashAccount)
                    .onChange(async value => {
                        this.plugin.settings.defaultPettyCashAccount = value;
                        await this.plugin.saveSettings();
                    })
            );
    }
}
