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

// Automatic badge appearance keyed by the delta sign; used when badge auto color is on.
type BadgeState = {
    icon: string;
    background: string;
    text: string;
    border: string;
};

const BADGE_STATES: Record<"positive" | "negative" | "neutral", BadgeState> = {
    positive: { icon: "\u25B2", background: "#B9F2B9", text: "#12841C", border: "transparent" },
    negative: { icon: "\u25BC", background: "#FFC7CE", text: "#A3121B", border: "transparent" },
    neutral: { icon: "", background: "#FFFFFF", text: "#000000", border: "#D1D5DB" },
};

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
    private readonly badgeIcon: HTMLSpanElement;
    private readonly badgeValue: HTMLSpanElement;
    private readonly subtitle: HTMLDivElement;

    constructor(options: VisualConstructorOptions) {
        this.events = options.host.eventService;
        this.formattingSettingsService = new FormattingSettingsService();
        this.target = options.element;

        this.card = document.createElement("div");
        this.card.className = "kpi-card kpi-loading";
        this.card.setAttribute("role", "group");
        this.card.setAttribute("aria-busy", "true");

        this.accent = document.createElement("div");
        this.accent.className = "kpi-accent";
        // Stay hidden until the first style pass knows the configured accent.
        this.accent.hidden = true;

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
        this.badgeIcon = document.createElement("span");
        this.badgeIcon.className = "kpi-badge-icon";
        this.badgeIcon.setAttribute("aria-hidden", "true");
        this.badgeValue = document.createElement("span");
        this.badgeValue.className = "kpi-badge-value";
        this.badge.append(this.badgeIcon, this.badgeValue);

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
            const metadata = dataView?.metadata;
            const hasRenderableData = !!(metadata?.columns?.length || dataView?.categorical?.values?.length);
            const hasPersistedObjects = !!metadata?.objects && Object.keys(metadata.objects).length > 0;

            // Rehydrate only when the update carries data or persisted formatting.
            // Empty/landing updates without objects must keep the last known settings,
            // otherwise customized colors (e.g. the accent bar) fall back to defaults.
            if (metadata && (hasRenderableData || hasPersistedObjects)) {
                this.formattingSettings = this.formattingSettingsService.populateFormattingSettingsModel(
                    VisualFormattingSettingsModel,
                    dataView
                );
            }

            // Landing page: show the card shell and skeletons until columns arrive.
            if (!hasRenderableData) {
                this.renderLoadingState(dataView);
                this.events.renderingFinished(options);
                return;
            }

            this.setLoading(false);

            const settings = this.formattingSettings;
            const measureColumns = dataView?.categorical?.values;
            const valueColumn = measureColumns?.find(column => column.source.roles?.value) ?? measureColumns?.[0];
            const deltaColumn = measureColumns?.find(column => column.source.roles?.delta)
                ?? measureColumns?.find(column => column !== valueColumn);

            const delta = this.getDeltaView(deltaColumn);
            this.renderStyle(dataView, delta.state);
            this.setText(this.title, settings.textCard.titleText.value || "");
            this.setText(this.subtitle, settings.textCard.subtitleText.value || "");
            this.setText(this.value, this.formatMeasure(valueColumn));
            this.renderDelta(delta.text, delta.state);

            this.events.renderingFinished(options);
        } catch (error) {
            this.events.renderingFailed(options, String(error));
        }
    }

    // Landing page: keep the styled card visible while Power BI is still loading data.
    private renderLoadingState(dataView?: powerbi.DataView): void {
        this.setLoading(true);
        this.renderStyle(dataView, BADGE_STATES.neutral);
        this.setText(this.title, "");
        this.setText(this.subtitle, "");
        this.setText(this.value, "");
        this.setText(this.badgeIcon, "");
        this.setText(this.badgeValue, "");
        this.setHidden(this.badgeIcon, true);
        if (this.badge.hasAttribute("aria-label")) {
            this.badge.removeAttribute("aria-label");
        }
    }

    // Apply format-pane styles; badge colors are automatic by default, else fx-aware manual colors.
    private renderStyle(dataView: powerbi.DataView | undefined, badgeState: BadgeState): void {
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
        this.setStyleVar("--subtitle-font-family", textCard.subtitleFontFamily.value || DefaultSettings.subtitleFontFamily);
        this.setStyleVar("--value-font-size", `${Math.max(1, textCard.valueFontSize.value)}px`);
        this.setStyleVar("--value-color", textCard.valueFontColor.value.value || DefaultSettings.valueFontColor);
        this.setStyleVar("--value-font-family", textCard.valueFontFamily.value || DefaultSettings.valueFontFamily);
        this.setStyleVar("--badge-radius", `${Math.max(0, badgeCard.cornerRadius.value)}px`);
        this.setStyleVar("--badge-font-size", `${Math.max(1, badgeCard.fontSize.value)}px`);
        this.setStyleVar("--badge-font-family", badgeCard.fontFamily.value || DefaultSettings.fontFamily);
        this.setStyleVar("--badge-padding", `${Math.max(0, badgeCard.padding.value)}px`);

        if (badgeCard.autoColor.value) {
            this.setStyleVar("--badge-background", badgeState.background);
            this.setStyleVar("--badge-color", badgeState.text);
            this.setStyleVar("--badge-border-color", badgeState.border);
        } else {
            this.setStyleVar(
                "--badge-background",
                this.getResolvedColor(
                    dataView,
                    "badge",
                    "backgroundColor",
                    badgeCard.backgroundColor.value.value || DefaultSettings.badgeBackground
                )
            );
            this.setStyleVar(
                "--badge-color",
                this.getResolvedColor(
                    dataView,
                    "badge",
                    "textColor",
                    badgeCard.textColor.value.value || DefaultSettings.badgeTextColor
                )
            );
            this.setStyleVar("--badge-border-color", "transparent");
        }
    }

    // Render the delta text and sign icon; colors are applied by renderStyle.
    private renderDelta(text: string, state: BadgeState): void {
        this.setText(this.badgeIcon, state.icon);
        this.setHidden(this.badgeIcon, !state.icon);
        this.setText(this.badgeValue, text);
        if (this.badge.getAttribute("aria-label") !== text) {
            this.badge.setAttribute("aria-label", text);
        }
    }

    // Badge state follows the displayed delta: values that format as zero stay neutral,
    // even when the raw value is a tiny floating-point residue (e.g. "0.00%" from 2.4e-16).
    private getDeltaView(column?: DataViewValueColumn): { state: BadgeState; text: string } {
        const rawDelta = column?.values?.[0];
        if (rawDelta === null || rawDelta === undefined || rawDelta === "") {
            return { state: BADGE_STATES.neutral, text: "-" };
        }

        const text = this.formatMeasure(column);
        const numericDelta = Number(rawDelta);
        const displaysZero = !/[1-9]/.test(text);
        if (!Number.isFinite(numericDelta) || numericDelta === 0 || displaysZero) {
            const zeroText = displaysZero ? valueFormatter.format(0, this.getFormatString(column)) : text;
            return { state: BADGE_STATES.neutral, text: zeroText };
        }

        return {
            state: numericDelta > 0 ? BADGE_STATES.positive : BADGE_STATES.negative,
            text,
        };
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

    private setLoading(loading: boolean): void {
        this.card.classList.toggle("kpi-loading", loading);
        const busy = loading ? "true" : "false";
        if (this.card.getAttribute("aria-busy") !== busy) {
            this.card.setAttribute("aria-busy", busy);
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
            return this.toColorString(defaultColor) ?? defaultColor;
        }

        const resolvedColor = dataViewObjects.getCommonValue(
            objects,
            { objectName, propertyName },
            defaultColor
        );
        return this.toColorString(resolvedColor) ?? this.toColorString(defaultColor) ?? defaultColor;
    }

    // Normalize the color shapes the host can return: string, fill, or ThemeColorData.
    private toColorString(value: unknown): string | undefined {
        if (typeof value === "string") {
            return value;
        }
        if (value && typeof value === "object") {
            const colorValue = value as { value?: unknown; solid?: { color?: unknown } };
            const solidColor = this.toColorString(colorValue.solid?.color);
            if (solidColor) {
                return solidColor;
            }
            return this.toColorString(colorValue.value);
        }
        return undefined;
    }

    // Dynamic format strings arrive per data point; fall back to the model format.
    private getFormatString(column?: DataViewValueColumn, index = 0): string | undefined {
        const dynamicFormat = column?.objects?.[index]?.general?.formatString;
        if (typeof dynamicFormat === "string" && dynamicFormat.trim() !== "") {
            return dynamicFormat;
        }
        return column?.source?.format;
    }

    // Null and blank measures render as a dash; nonblank values retain Power BI formatting.
    private formatMeasure(column?: DataViewValueColumn): string {
        const value = column?.values?.[0];
        if (value === null || value === undefined || value === "") {
            return "-";
        }
        return valueFormatter.format(value, this.getFormatString(column));
    }

    /** Return the modern format-pane model built from the current settings. */
    public getFormattingModel(): powerbi.visuals.FormattingModel {
        // Manual badge colors only make sense when automatic sign coloring is off.
        const autoColor = this.formattingSettings.badgeCard.autoColor.value;
        this.formattingSettings.badgeCard.backgroundColor.visible = !autoColor;
        this.formattingSettings.badgeCard.textColor.visible = !autoColor;
        return this.formattingSettingsService.buildFormattingModel(this.formattingSettings);
    }
}