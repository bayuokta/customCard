/*
*  Power BI Visual CLI
*
*  Copyright (c) Microsoft Corporation
*  All rights reserved.
*  MIT License
*
*  Permission is hereby granted, free of charge, to any person obtaining a copy
*  of this software and associated documentation files (the ""Software""), to deal
*  in the Software without restriction, including without limitation the rights
*  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
*  copies of the Software, and to permit persons to whom the Software is
*  furnished to do so, subject to the following conditions:
*
*  The above copyright notice and this permission notice shall be included in
*  all copies or substantial portions of the Software.
*
*  THE SOFTWARE IS PROVIDED *AS IS*, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
*  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
*  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
*  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
*  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
*  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
*  THE SOFTWARE.
*/
"use strict";

import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService } from "powerbi-visuals-utils-formattingmodel";
import { dataViewObjects } from "powerbi-visuals-utils-dataviewutils";
import { valueFormatter } from "powerbi-visuals-utils-formattingutils";
import "./../style/visual.less";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import IVisualEventService = powerbi.extensibility.IVisualEventService;
import DataViewValueColumn = powerbi.DataViewValueColumn;

import { VisualFormattingSettingsModel } from "./settings";

// Render a responsive KPI card using DOM nodes so all report text remains inert text.
export class Visual implements IVisual {
    private readonly events: IVisualEventService;
    private readonly target: HTMLElement;
    private readonly formattingSettingsService: FormattingSettingsService;
    private formattingSettings = new VisualFormattingSettingsModel();
    private readonly card: HTMLDivElement;
    private readonly accent: HTMLDivElement;
    private readonly title: HTMLDivElement;
    private readonly value: HTMLDivElement;
    private readonly badge: HTMLDivElement;
    private readonly badgeValue: HTMLSpanElement;
    private readonly subtitle: HTMLDivElement;

    constructor(options: VisualConstructorOptions) {
        this.events = options.host.eventService;
        this.formattingSettingsService = new FormattingSettingsService();
        this.target = options.element;

        this.card = document.createElement("div");
        this.card.className = "kpi-card";
        this.card.setAttribute("role", "group");

        this.accent = document.createElement("div");
        this.accent.className = "kpi-accent";

        const content = document.createElement("div");
        content.className = "kpi-content";

        this.title = document.createElement("div");
        this.title.className = "kpi-title";

        const valueRow = document.createElement("div");
        valueRow.className = "kpi-value-row";

        this.value = document.createElement("div");
        this.value.className = "kpi-value";

        this.badge = document.createElement("div");
        this.badge.className = "kpi-badge";
        this.badgeValue = document.createElement("span");
        this.badgeValue.className = "kpi-badge-value";
        this.badge.append(this.badgeValue);

        this.subtitle = document.createElement("div");
        this.subtitle.className = "kpi-subtitle";

        valueRow.append(this.value, this.badge);
        content.append(this.title, valueRow, this.subtitle);
        this.card.append(this.accent, content);
        this.target.replaceChildren(this.card);
    }

    public update(options: VisualUpdateOptions): void {
        this.events.renderingStarted(options);

        try {
            const dataView = options.dataViews?.[0];
            if (dataView) {
                this.formattingSettings = this.formattingSettingsService.populateFormattingSettingsModel(
                    VisualFormattingSettingsModel,
                    dataView
                );
            }

            const settings = this.formattingSettings;
            this.renderStyle(dataView);
            this.title.textContent = settings.textCard.titleText.value || "";
            this.subtitle.textContent = settings.textCard.subtitleText.value || "";

            const measureColumns = dataView?.categorical?.values;
            const valueColumn = measureColumns?.find(column => column.source.roles?.value) ?? measureColumns?.[0];
            const deltaColumn = measureColumns?.find(column => column.source.roles?.delta)
                ?? measureColumns?.find(column => column !== valueColumn);

            this.value.textContent = this.formatMeasure(valueColumn);
            this.renderDelta(deltaColumn, dataView);

            this.events.renderingFinished(options);
        } catch (error) {
            this.events.renderingFailed(options, String(error));
        }
    }

    // Apply format-pane styles while allowing fx-resolved fills to override defaults.
    private renderStyle(dataView?: powerbi.DataView): void {
        const { textCard, badgeCard, cardStyleCard } = this.formattingSettings;
        const style = this.card.style;
        const cardBackground = cardStyleCard.backgroundColor.value.value || "#FFFFFF";
        const accentColor = this.getResolvedColor(
            dataView,
            "cardStyle",
            "accentColor",
            cardStyleCard.accentColor.value.value || "#1F4E96"
        );

        style.setProperty("--card-background", cardBackground);
        style.setProperty("--card-frame-color", cardStyleCard.showBorder.value ? accentColor : cardBackground);
        style.setProperty("--card-border-width", cardStyleCard.showBorder.value ? "1px" : "0");
        style.setProperty("--card-radius", `${Math.max(0, cardStyleCard.cornerRadius.value)}px`);
        style.setProperty("--accent-height", `${Math.max(0, cardStyleCard.accentHeight.value)}px`);
        style.setProperty("--accent-color", accentColor);
        this.accent.hidden = !cardStyleCard.showAccentBar.value;

        style.setProperty("--title-font-size", `${Math.max(1, textCard.titleFontSize.value)}px`);
        style.setProperty("--title-color", textCard.titleFontColor.value.value || "#333333");
        style.setProperty("--title-font-family", textCard.titleFontFamily.value || "Segoe UI");
        style.setProperty("--subtitle-font-size", `${Math.max(1, textCard.subtitleFontSize.value)}px`);
        style.setProperty("--subtitle-color", textCard.subtitleFontColor.value.value || "#777777");
        style.setProperty("--subtitle-font-family", textCard.subtitleFontFamily.value || "Segoe UI");
        style.setProperty("--value-font-size", `${Math.max(1, textCard.valueFontSize.value)}px`);
        style.setProperty("--value-color", textCard.valueFontColor.value.value || "#262626");
        style.setProperty("--value-font-family", textCard.valueFontFamily.value || "Segoe UI");
        style.setProperty("--badge-radius", `${Math.max(0, badgeCard.cornerRadius.value)}px`);
        style.setProperty("--badge-font-size", `${Math.max(1, badgeCard.fontSize.value)}px`);
        style.setProperty("--badge-font-family", badgeCard.fontFamily.value || "Segoe UI");
        style.setProperty("--badge-padding", `${Math.max(0, badgeCard.padding.value)}px`);
    }

    // Apply the measure's own format string and use sign-based colors unless fx overrides them.
    private renderDelta(column?: DataViewValueColumn, dataView?: powerbi.DataView): void {
        const rawDelta = column?.values?.[0];
        const hasDelta = rawDelta !== null && rawDelta !== undefined && rawDelta !== "";
        const numericDelta = hasDelta ? Number(rawDelta) : 0;
        const direction = Number.isFinite(numericDelta) ? Math.sign(numericDelta) : 0;
        const settings = this.formattingSettings.badgeCard;

        this.badgeValue.textContent = this.formatMeasure(column);
        this.badge.setAttribute("aria-label", this.badgeValue.textContent);

        const defaultBackground = direction < 0 ? "#FADBD8" : direction > 0 ? "#DDF3E4" : "#E9EDF2";
        const defaultText = direction < 0 ? "#8B1E1E" : direction > 0 ? "#176B37" : "#4A5560";
        this.card.style.setProperty(
            "--badge-background",
            this.getResolvedColor(
                dataView,
                "badge",
                "backgroundColor",
                settings.backgroundColor.value.value || defaultBackground
            )
        );
        this.card.style.setProperty(
            "--badge-color",
            this.getResolvedColor(dataView, "badge", "textColor", settings.textColor.value.value || defaultText)
        );
    }

    // Power BI supplies resolved conditional fills in metadata objects for the visual.
    private getResolvedColor(
        dataView: powerbi.DataView | undefined,
        objectName: string,
        propertyName: string,
        defaultColor: string
    ): string {
        const objects = dataView?.metadata?.objects;
        if (!objects) {
            return defaultColor;
        }

        const resolvedColor = dataViewObjects.getCommonValue(
            objects,
            { objectName, propertyName },
            defaultColor
        );
        if (typeof resolvedColor === "string") {
            return resolvedColor;
        }

        if (resolvedColor && typeof resolvedColor === "object") {
            const colorValue = resolvedColor as { value?: unknown; solid?: { color?: unknown } };
            if (typeof colorValue.solid?.color === "string") {
                return colorValue.solid.color;
            }
            if (typeof colorValue.value === "string") {
                return colorValue.value;
            }
        }

        return defaultColor;
    }

    // Null and blank measures render as a dash; nonblank values retain Power BI formatting.
    private formatMeasure(column?: DataViewValueColumn): string {
        const value = column?.values?.[0];
        if (value === null || value === undefined || value === "") {
            return "-";
        }
        return valueFormatter.format(value, column?.source.format);
    }

    /** Return the modern format-pane model built from the current settings. */
    public getFormattingModel(): powerbi.visuals.FormattingModel {
        return this.formattingSettingsService.buildFormattingModel(this.formattingSettings);
    }
}