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

import { DefaultSettings, VisualFormattingSettingsModel } from "./settings";

// Badge colors follow the delta sign when no constant or conditional fill is set.
const BADGE_PALETTE = {
    negative: { background: DefaultSettings.badgeBackground, text: DefaultSettings.badgeTextColor },
    positive: { background: "#DDF3E4", text: "#176B37" },
    neutral: { background: "#E9EDF2", text: "#4A5560" },
} as const;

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
            const measureColumns = dataView?.categorical?.values;
            const valueColumn = measureColumns?.find(column => column.source.roles?.value) ?? measureColumns?.[0];
            const deltaColumn = measureColumns?.find(column => column.source.roles?.delta)
                ?? measureColumns?.find(column => column !== valueColumn);

            this.renderStyle(dataView, deltaColumn);
            this.setText(this.title, settings.textCard.titleText.value || "");
            this.setText(this.subtitle, settings.textCard.subtitleText.value || "");
            this.setText(this.value, this.formatMeasure(valueColumn));
            this.renderDelta(deltaColumn);

            this.events.renderingFinished(options);
        } catch (error) {
            this.events.renderingFailed(options, String(error));
        }
    }

    // Apply format-pane styles while allowing fx-resolved fills to override defaults.
    private renderStyle(dataView?: powerbi.DataView, deltaColumn?: DataViewValueColumn): void {
        const { textCard, badgeCard, cardStyleCard } = this.formattingSettings;
        const cardBackground = cardStyleCard.backgroundColor.value.value || DefaultSettings.cardBackground;
        const accentColor = this.getResolvedColor(
            dataView,
            "cardStyle",
            "accentColor",
            cardStyleCard.accentColor.value.value || DefaultSettings.accentColor
        );
        this.setStyleVar("--card-background", cardBackground);
        this.setStyleVar("--card-radius", `${Math.max(0, cardStyleCard.cornerRadius.value)}px`);
        this.setStyleVar("--accent-height", `${Math.max(0, cardStyleCard.accentHeight.value)}px`);
        this.setStyleVar("--accent-color", accentColor);
        this.setHidden(this.accent, !cardStyleCard.showAccentBar.value);

        this.setStyleVar("--title-font-size", `${Math.max(1, textCard.titleFontSize.value)}px`);
        this.setStyleVar("--title-color", textCard.titleFontColor.value.value || DefaultSettings.titleFontColor);
        this.setStyleVar("--title-font-family", textCard.titleFontFamily.value || DefaultSettings.fontFamily);
        this.setStyleVar("--subtitle-font-size", `${Math.max(1, textCard.subtitleFontSize.value)}px`);
        this.setStyleVar("--subtitle-color", textCard.subtitleFontColor.value.value || DefaultSettings.subtitleFontColor);
        this.setStyleVar("--subtitle-font-family", textCard.subtitleFontFamily.value || DefaultSettings.fontFamily);
        this.setStyleVar("--value-font-size", `${Math.max(1, textCard.valueFontSize.value)}px`);
        this.setStyleVar("--value-color", textCard.valueFontColor.value.value || DefaultSettings.valueFontColor);
        this.setStyleVar("--value-font-family", textCard.valueFontFamily.value || DefaultSettings.fontFamily);
        this.setStyleVar("--badge-radius", `${Math.max(0, badgeCard.cornerRadius.value)}px`);
        this.setStyleVar("--badge-font-size", `${Math.max(1, badgeCard.fontSize.value)}px`);
        this.setStyleVar("--badge-font-family", badgeCard.fontFamily.value || DefaultSettings.fontFamily);
        this.setStyleVar("--badge-padding", `${Math.max(0, badgeCard.padding.value)}px`);

        const defaultBadge = this.getBadgePalette(deltaColumn);
        this.setStyleVar(
            "--badge-background",
            this.getResolvedColor(
                dataView,
                "badge",
                "backgroundColor",
                badgeCard.backgroundColor.value.value || defaultBadge.background
            )
        );
        this.setStyleVar(
            "--badge-color",
            this.getResolvedColor(
                dataView,
                "badge",
                "textColor",
                badgeCard.textColor.value.value || defaultBadge.text
            )
        );
    }

    // Render the delta text; its colors are applied by renderStyle.
    private renderDelta(column?: DataViewValueColumn): void {
        const text = this.formatMeasure(column);
        this.setText(this.badgeValue, text);
        if (this.badge.getAttribute("aria-label") !== text) {
            this.badge.setAttribute("aria-label", text);
        }
    }

    // Sign-based badge colors used when neither a constant nor a conditional fill applies.
    private getBadgePalette(column?: DataViewValueColumn): { background: string; text: string } {
        const rawDelta = column?.values?.[0];
        const hasDelta = rawDelta !== null && rawDelta !== undefined && rawDelta !== "";
        const numericDelta = hasDelta ? Number(rawDelta) : 0;
        const direction = Number.isFinite(numericDelta) ? Math.sign(numericDelta) : 0;

        if (direction < 0) {
            return BADGE_PALETTE.negative;
        }
        if (direction > 0) {
            return BADGE_PALETTE.positive;
        }
        return BADGE_PALETTE.neutral;
    }

    // Only mutate the DOM when a value actually changes, avoiding needless reflow on resize.
    private setText(element: HTMLElement, text: string): void {
        if (element.textContent !== text) {
            element.textContent = text;
        }
    }

    private setStyleVar(name: string, value: string): void {
        if (this.card.style.getPropertyValue(name) !== value) {
            this.card.style.setProperty(name, value);
        }
    }

    private setHidden(element: HTMLElement, hidden: boolean): void {
        if (element.hidden !== hidden) {
            element.hidden = hidden;
        }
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