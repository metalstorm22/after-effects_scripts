/*
  KBar Scriptlet: Number Counter Builder

  Usage:
  1. Select one or more text layers in an active composition.
  2. Run from KBar as a scriptlet.

  What it does:
  - Adds a controller null with:
      - Start Value
      - End Value
      - Counter Progress
      - Decimal Places
      - Prefix Layer
      - Suffix Layer
  - Creates editable guide text layers for prefix and suffix.
  - Drives the selected text layer's Source Text with an expression-based counter.

  Notes:
  - After Effects does not provide a native text input effect control, so prefix/suffix
    are handled with helper text layers referenced by Layer Control effects.
  - The Counter Progress slider is seeded with 0% and 100% keyframes across the layer span.
*/

(function numberCounterScriptlet() {
    var currentStep = "startup";

    function fail(message) {
        alert(message);
        throw new Error(message);
    }

    function compIsValid(item) {
        return item && (item instanceof CompItem);
    }

    function safeName(name) {
        return name.replace(/[\\\/:*?"<>|]/g, "_");
    }

    function addNamedEffect(layer, matchName, effectName) {
        currentStep = "Adding effect \"" + effectName + "\" to layer \"" + layer.name + "\"";
        var effect = layer.property("ADBE Effect Parade").addProperty(matchName);
        if (!effect) {
            fail("Could not add effect: " + matchName);
        }
        effect.name = effectName;
        return effect;
    }

    function requireProp(effect, propName) {
        var prop = effect.property(propName);
        if (!prop) {
            fail("Missing property \"" + propName + "\" on effect \"" + effect.name + "\".");
        }
        return prop;
    }

    function setExpression(prop, expressionText, label) {
        currentStep = "Setting expression on " + label;
        try {
            prop.expression = expressionText;
        } catch (err) {
            fail("Could not set expression on " + label + ".");
        }
    }

    function addSlider(layer, name, value) {
        var fx = addNamedEffect(layer, "ADBE Slider Control", name);
        requireProp(fx, "Slider").setValue(value);
        return fx;
    }

    function addLayerControl(layer, name) {
        return addNamedEffect(layer, "ADBE Layer Control", name);
    }

    function getSourceTextProperty(textLayer) {
        var textGroup = textLayer.property("ADBE Text Properties");
        if (!textGroup) {
            fail("Layer \"" + textLayer.name + "\" is missing text properties.");
        }

        var sourceText = textGroup.property("ADBE Text Document");
        if (!sourceText) {
            fail("Layer \"" + textLayer.name + "\" is missing Source Text.");
        }

        return sourceText;
    }

    function addHelperTextLayer(comp, name, text, inPoint, outPoint) {
        currentStep = "Creating helper text layer \"" + name + "\"";
        var helper = comp.layers.addText(text);

        helper.name = name;
        helper.guideLayer = true;
        helper.label = 11;
        helper.inPoint = inPoint;
        helper.outPoint = outPoint;

        helper.property("ADBE Transform Group").property("ADBE Position").setValue([
            180,
            120 + (helper.index * 24)
        ]);

        return helper;
    }

    function counterExpression(ctrlName) {
        return [
            "ctrl = thisComp.layer(\"" + ctrlName + "\");",
            "startVal = ctrl.effect(\"Start Value\")(\"Slider\");",
            "endVal = ctrl.effect(\"End Value\")(\"Slider\");",
            "progress = ctrl.effect(\"Counter Progress\")(\"Slider\") / 100;",
            "decimals = Math.max(0, Math.round(ctrl.effect(\"Decimal Places\")(\"Slider\")));",
            "progress = Math.max(0, Math.min(1, progress));",
            "valueNow = startVal + ((endVal - startVal) * progress);",
            "pow = Math.pow(10, decimals);",
            "rounded = Math.round(valueNow * pow) / pow;",
            "numberText = decimals > 0 ? rounded.toFixed(decimals) : Math.round(rounded).toString();",
            "",
            "function layerText(effectName) {",
            "  try {",
            "    var target = ctrl.effect(effectName)(\"Layer\");",
            "    if (!target) {",
            "      return \"\";",
            "    }",
            "    var src = target.text.sourceText;",
            "    if (src && src.text !== undefined) {",
            "      return src.text;",
            "    }",
            "    return src.toString();",
            "  } catch (err) {",
            "    return \"\";",
            "  }",
            "}",
            "",
            "output = layerText(\"Prefix Layer\") + numberText + layerText(\"Suffix Layer\");",
            "try {",
            "  text.sourceText.style.setText(output);",
            "} catch (err) {",
            "  output;",
            "}"
        ].join("\n");
    }

    function createController(comp, targetLayer) {
        currentStep = "Creating controller for \"" + targetLayer.name + "\"";
        var ctrlName = safeName(targetLayer.name) + " Counter CTRL " + targetLayer.index;
        var ctrl = comp.layers.addNull();

        ctrl.name = ctrlName;
        ctrl.label = 10;
        ctrl.inPoint = targetLayer.inPoint;
        ctrl.outPoint = targetLayer.outPoint;
        ctrl.moveBefore(targetLayer);

        var startFx = addSlider(ctrl, "Start Value", 0);
        var endFx = addSlider(ctrl, "End Value", 100);
        var progressFx = addSlider(ctrl, "Counter Progress", 0);
        addSlider(ctrl, "Decimal Places", 0);
        addLayerControl(ctrl, "Prefix Layer");
        addLayerControl(ctrl, "Suffix Layer");

        var progressProp = requireProp(progressFx, "Slider");
        progressProp.setValueAtTime(targetLayer.inPoint, 0);
        progressProp.setValueAtTime(targetLayer.outPoint, 100);

        requireProp(startFx, "Slider").setValue(0);
        requireProp(endFx, "Slider").setValue(100);

        return ctrl;
    }

    function wireHelperLayer(effect, helperLayer) {
        currentStep = "Linking helper layer \"" + helperLayer.name + "\"";
        requireProp(effect, "Layer").setValue(helperLayer.index);
    }

    function processTextLayer(comp, targetLayer) {
        currentStep = "Preparing text layer \"" + targetLayer.name + "\"";
        var layerName = targetLayer.name;
        var inPoint = targetLayer.inPoint;
        var outPoint = targetLayer.outPoint;
        var ctrl = createController(comp, targetLayer);
        var prefixLayer = addHelperTextLayer(comp, layerName + " Prefix", "", inPoint, outPoint);
        var suffixLayer = addHelperTextLayer(comp, layerName + " Suffix", "", inPoint, outPoint);

        currentStep = "Reordering helper layers for \"" + layerName + "\"";
        prefixLayer.moveBefore(ctrl);
        suffixLayer.moveBefore(ctrl);

        wireHelperLayer(ctrl.effect("Prefix Layer"), prefixLayer);
        wireHelperLayer(ctrl.effect("Suffix Layer"), suffixLayer);

        setExpression(getSourceTextProperty(targetLayer), counterExpression(ctrl.name), "Counter Source Text");
    }

    app.beginUndoGroup("Build Number Counter");

    try {
        currentStep = "Reading active composition";
        var comp = app.project.activeItem;
        if (!compIsValid(comp)) {
            fail("Open a composition and select at least one text layer.");
        }

        currentStep = "Reading selected layers";
        var layers = comp.selectedLayers;
        if (!layers || layers.length === 0) {
            fail("Select at least one text layer.");
        }

        var targetLayers = [];
        for (var i = layers.length - 1; i >= 0; i--) {
            if (layers[i] && layers[i].property("ADBE Text Properties")) {
                targetLayers.push({
                    index: layers[i].index,
                    layer: layers[i]
                });
            }
        }

        if (targetLayers.length === 0) {
            fail("Select at least one text layer.");
        }

        targetLayers.sort(function(a, b) {
            return b.index - a.index;
        });

        for (var j = 0; j < targetLayers.length; j++) {
            processTextLayer(comp, targetLayers[j].layer);
        }
    } catch (err) {
        alert("Number counter script failed at " + currentStep + ": " + (err && err.message ? err.message : err.toString()));
    } finally {
        app.endUndoGroup();
    }
})();
