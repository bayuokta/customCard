/*
 *  Power BI Visualizations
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
import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";
import { dataViewWildcard } from "powerbi-visuals-utils-dataviewutils";

import FormattingSettingsCard = formattingSettings.SimpleCard;
import FormattingSettingsSlice = formattingSettings.Slice;
import FormattingSettingsModel = formattingSettings.Model;

// Apply the wildcard selector and instance kind required for the Power BI fx control.
function enableConditionalFormatting(slice: formattingSettings.ColorPicker): void {
    const selector = dataViewWildcard.createDataViewWildcardSelector(
        dataViewWildcard.DataViewWildcardMatchingOption.InstancesAndTotals
    );
    slice.selector = selector;
    slice.altConstantSelector = {};
    slice.instanceKind = powerbi.VisualEnumerationInstanceKinds.ConstantOrRule;
}

// Single source of truth for defaults shared by the format pane and the renderer.
export const DefaultSettings = {
    titleFontColor: "#000000",
    subtitleFontColor: "#666666",
    valueFontColor: "#252423",
    accentColor: "#154D93",
    cardBackground: "#FFFFFF",
    badgeBackground: "#E9EDF2",
    badgeTextColor: "#4A5560",
    fontFamily: "Segoe UI",
    valueFontFamily: "Segoe UI Semibold",
    subtitleFontFamily: "Segoe UI Light",
} as const;

// Text properties control the title, subtitle, and main measure independently.
class TextCardSettings extends FormattingSettingsCard {
    titleText = new formattingSettings.TextInput({ name: "titleText", displayName: "Title text", value: "Total Sales In (M)", placeholder: "Enter a title" });
    titleFontSize = new formattingSettings.NumUpDown({ name: "titleFontSize", displayName: "Title font size", value: 24 });
    titleFontColor = new formattingSettings.ColorPicker({ name: "titleFontColor", displayName: "Title font color", value: { value: DefaultSettings.titleFontColor } });
    titleFontFamily = new formattingSettings.FontPicker({ name: "titleFontFamily", displayName: "Title font family", value: DefaultSettings.fontFamily });
    subtitleText = new formattingSettings.TextInput({ name: "subtitleText", displayName: "Subtitle text", value: "Amount Sales In", placeholder: "Enter a subtitle" });
    subtitleFontSize = new formattingSettings.NumUpDown({ name: "subtitleFontSize", displayName: "Subtitle font size", value: 20 });
    subtitleFontColor = new formattingSettings.ColorPicker({ name: "subtitleFontColor", displayName: "Subtitle font color", value: { value: DefaultSettings.subtitleFontColor } });
    subtitleFontFamily = new formattingSettings.FontPicker({ name: "subtitleFontFamily", displayName: "Subtitle font family", value: DefaultSettings.subtitleFontFamily });
    valueFontSize = new formattingSettings.NumUpDown({ name: "valueFontSize", displayName: "Value font size", value: 34 });
    valueFontColor = new formattingSettings.ColorPicker({ name: "valueFontColor", displayName: "Value font color", value: { value: DefaultSettings.valueFontColor } });
    valueFontFamily = new formattingSettings.FontPicker({ name: "valueFontFamily", displayName: "Value font family", value: DefaultSettings.valueFontFamily });

    name = "text";
    displayName = "Text";
    slices: Array<FormattingSettingsSlice> = [
        this.titleText, this.titleFontSize, this.titleFontColor, this.titleFontFamily,
        this.subtitleText, this.subtitleFontSize, this.subtitleFontColor, this.subtitleFontFamily,
        this.valueFontSize, this.valueFontColor, this.valueFontFamily
    ];
}

// Badge colors support both conditional rules and a constant color selection.
class BadgeCardSettings extends FormattingSettingsCard {
    autoColor = new formattingSettings.ToggleSwitch({
        name: "autoColor",
        displayName: "Auto color by delta sign",
        description: "Green for positive, red for negative, neutral white for zero.",
        value: true
    });
    backgroundColor = new formattingSettings.ColorPicker({ name: "backgroundColor", displayName: "Badge background color", value: { value: DefaultSettings.badgeBackground } });
    textColor = new formattingSettings.ColorPicker({ name: "textColor", displayName: "Badge text color", value: { value: DefaultSettings.badgeTextColor } });
    cornerRadius = new formattingSettings.NumUpDown({ name: "cornerRadius", displayName: "Badge corner radius", value: 4 });
    fontSize = new formattingSettings.NumUpDown({ name: "fontSize", displayName: "Badge font size", value: 18 });
    fontFamily = new formattingSettings.FontPicker({ name: "fontFamily", displayName: "Badge font family", value: DefaultSettings.fontFamily });
    padding = new formattingSettings.NumUpDown({ name: "padding", displayName: "Badge padding", value: 4 });

    name = "badge";
    displayName = "Badge";
    slices: Array<FormattingSettingsSlice> = [
        this.autoColor, this.backgroundColor, this.textColor, this.cornerRadius,
        this.fontSize, this.fontFamily, this.padding
    ];

    constructor() {
        super();
        enableConditionalFormatting(this.backgroundColor);
        enableConditionalFormatting(this.textColor);
    }
}

// Card style controls the surface, top accent, and outer rounding.
class CardStyleSettings extends FormattingSettingsCard {
    backgroundColor = new formattingSettings.ColorPicker({ name: "backgroundColor", displayName: "Background color", value: { value: DefaultSettings.cardBackground } });
    accentColor = new formattingSettings.ColorPicker({ name: "accentColor", displayName: "Accent bar color", value: { value: DefaultSettings.accentColor } });
    accentHeight = new formattingSettings.NumUpDown({ name: "accentHeight", displayName: "Accent bar height", value: 6 });
    cornerRadius = new formattingSettings.NumUpDown({ name: "cornerRadius", displayName: "Corner radius", value: 8 });
    showAccentBar = new formattingSettings.ToggleSwitch({ name: "showAccentBar", displayName: "Show accent bar", value: true });

    name = "cardStyle";
    displayName = "Card style";
    slices: Array<FormattingSettingsSlice> = [
        this.backgroundColor, this.accentColor, this.accentHeight, this.cornerRadius, this.showAccentBar
    ];

    constructor() {
        super();
        enableConditionalFormatting(this.accentColor);
    }
}

// The modern formatting model exposes the three user-facing format cards.
export class VisualFormattingSettingsModel extends FormattingSettingsModel {
    textCard = new TextCardSettings();
    badgeCard = new BadgeCardSettings();
    cardStyleCard = new CardStyleSettings();

    cards = [this.textCard, this.badgeCard, this.cardStyleCard];
}
