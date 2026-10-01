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

// Text properties control the title, subtitle, and main measure independently.
class TextCardSettings extends FormattingSettingsCard {
    titleText = new formattingSettings.TextInput({ name: "titleText", displayName: "Title text", value: "Total Sales In (M)", placeholder: "Enter a title" });
    titleFontSize = new formattingSettings.NumUpDown({ name: "titleFontSize", displayName: "Title font size", value: 14 });
    titleFontColor = new formattingSettings.ColorPicker({ name: "titleFontColor", displayName: "Title font color", value: { value: "#333333" } });
    titleFontFamily = new formattingSettings.FontPicker({ name: "titleFontFamily", displayName: "Title font family", value: "Segoe UI" });
    subtitleText = new formattingSettings.TextInput({ name: "subtitleText", displayName: "Subtitle text", value: "Amount Sales In", placeholder: "Enter a subtitle" });
    subtitleFontSize = new formattingSettings.NumUpDown({ name: "subtitleFontSize", displayName: "Subtitle font size", value: 11 });
    subtitleFontColor = new formattingSettings.ColorPicker({ name: "subtitleFontColor", displayName: "Subtitle font color", value: { value: "#777777" } });
    subtitleFontFamily = new formattingSettings.FontPicker({ name: "subtitleFontFamily", displayName: "Subtitle font family", value: "Segoe UI" });
    valueFontSize = new formattingSettings.NumUpDown({ name: "valueFontSize", displayName: "Value font size", value: 26 });
    valueFontColor = new formattingSettings.ColorPicker({ name: "valueFontColor", displayName: "Value font color", value: { value: "#262626" } });
    valueFontFamily = new formattingSettings.FontPicker({ name: "valueFontFamily", displayName: "Value font family", value: "Segoe UI" });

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
    backgroundColor = new formattingSettings.ColorPicker({ name: "backgroundColor", displayName: "Badge background color", value: { value: "#FADBD8" } });
    textColor = new formattingSettings.ColorPicker({ name: "textColor", displayName: "Badge text color", value: { value: "#8B1E1E" } });
    cornerRadius = new formattingSettings.NumUpDown({ name: "cornerRadius", displayName: "Badge corner radius", value: 4 });
    fontSize = new formattingSettings.NumUpDown({ name: "fontSize", displayName: "Badge font size", value: 12 });
    fontFamily = new formattingSettings.FontPicker({ name: "fontFamily", displayName: "Badge font family", value: "Segoe UI" });
    padding = new formattingSettings.NumUpDown({ name: "padding", displayName: "Badge padding", value: 4 });

    name = "badge";
    displayName = "Badge";
    slices: Array<FormattingSettingsSlice> = [
        this.backgroundColor, this.textColor, this.cornerRadius,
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
    backgroundColor = new formattingSettings.ColorPicker({ name: "backgroundColor", displayName: "Background color", value: { value: "#FFFFFF" } });
    accentColor = new formattingSettings.ColorPicker({ name: "accentColor", displayName: "Accent bar color", value: { value: "#1F4E96" } });
    accentHeight = new formattingSettings.NumUpDown({ name: "accentHeight", displayName: "Accent bar height", value: 4 });
    cornerRadius = new formattingSettings.NumUpDown({ name: "cornerRadius", displayName: "Corner radius", value: 8 });
    showAccentBar = new formattingSettings.ToggleSwitch({ name: "showAccentBar", displayName: "Show accent bar", value: true });
    showBorder = new formattingSettings.ToggleSwitch({ name: "showBorder", displayName: "Show border", value: true });

    name = "cardStyle";
    displayName = "Card style";
    slices: Array<FormattingSettingsSlice> = [
        this.backgroundColor, this.accentColor, this.accentHeight, this.cornerRadius,
        this.showAccentBar, this.showBorder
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
