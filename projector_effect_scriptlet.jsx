/*
  KBar Scriptlet: Modern Projector Look

  Usage:
  1. Select one or more footage/image/video layers in an active composition.
  2. Run from KBar as a scriptlet.

  What it does:
  - Adds a startup flicker using Exposure.
  - Builds a blurred bloom stack above the source layer.
  - Adds a softer wide halation layer for projector spill.
  - Creates a small controller null so the look can be tuned quickly later.
*/

(function projectorEffectScriptlet() {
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
        var effect = layer.property("ADBE Effect Parade").addProperty(matchName);
        if (!effect) {
            fail("Could not add effect: " + matchName);
        }
        effect.name = effectName;
        return effect;
    }

    function setProp(effect, propName, value) {
        var prop = effect.property(propName);
        if (prop) {
            prop.setValue(value);
        }
    }

    function requireProp(effect, propName) {
        var prop = effect.property(propName);
        if (!prop) {
            fail("Missing property \"" + propName + "\" on effect \"" + effect.name + "\".");
        }
        return prop;
    }

    function setExpression(prop, expressionText, label) {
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

    function addColor(layer, name, value) {
        var fx = addNamedEffect(layer, "ADBE Color Control", name);
        requireProp(fx, "Color").setValue(value);
        return fx;
    }

    function exposureExpression(ctrlName) {
        return [
            "ctrl = thisComp.layer(\"" + ctrlName + "\");",
            "startupDur = Math.max(ctrl.effect(\"Startup Duration\")(\"Slider\"), 0.01);",
            "startupAmt = ctrl.effect(\"Startup Intensity\")(\"Slider\") / 100;",
            "steadyAmt = ctrl.effect(\"Steady Flicker\")(\"Slider\") / 100;",
            "posterizeTime(18);",
            "t = time - inPoint;",
            "steady = wiggle(10, steadyAmt) - value;",
            "ramp = 0;",
            "if (t >= 0 && t < 0.22) {",
            "  ramp = linear(t, 0, 0.22, -3.2, 0);",
            "}",
            "startup = 0;",
            "if (t >= 0 && t < startupDur) {",
            "  n = Math.floor(t * 20);",
            "  seedRandom(index * 1000 + n, true);",
            "  startup = random(-startupAmt, startupAmt * 0.75) * (1 - (t / startupDur));",
            "}",
            "steady + startup + ramp - 0.05;"
        ].join("\n");
    }

    function bloomOpacityExpression(ctrlName, sliderName, wiggleAmount) {
        return [
            "ctrl = thisComp.layer(\"" + ctrlName + "\");",
            "base = ctrl.effect(\"" + sliderName + "\")(\"Slider\");",
            "master = ctrl.effect(\"Overall Opacity\")(\"Slider\") / 100;",
            "startupDur = Math.max(ctrl.effect(\"Startup Duration\")(\"Slider\"), 0.01);",
            "t = time - inPoint;",
            "kick = 0;",
            "if (t >= 0 && t < startupDur) {",
            "  n = Math.floor(t * 18);",
            "  seedRandom(index * 2000 + n, true);",
            "  kick = random(-20, 30) * (1 - (t / startupDur));",
            "}",
            "steady = wiggle(12, " + wiggleAmount + ") - value;",
            "o = (base + kick + steady) * master;",
            "Math.max(0, Math.min(100, o));"
        ].join("\n");
    }

    function sourceOpacityExpression(ctrlName) {
        return [
            "ctrl = thisComp.layer(\"" + ctrlName + "\");",
            "ctrl.effect(\"Overall Opacity\")(\"Slider\");"
        ].join("\n");
    }

    function createController(comp, sourceLayer) {
        var ctrlName = safeName(sourceLayer.name) + " Projector CTRL " + sourceLayer.index;
        var ctrl = comp.layers.addSolid([1, 1, 1], ctrlName, comp.width, comp.height, comp.pixelAspect, comp.duration);

        ctrl.name = ctrlName;
        ctrl.adjustmentLayer = true;
        ctrl.label = 9;
        ctrl.shy = true;
        ctrl.inPoint = sourceLayer.inPoint;
        ctrl.outPoint = sourceLayer.outPoint;
        ctrl.moveBefore(sourceLayer);

        addSlider(ctrl, "Startup Duration", 0.8);
        addSlider(ctrl, "Startup Intensity", 95);
        addSlider(ctrl, "Steady Flicker", 7);
        addSlider(ctrl, "Overall Opacity", 100);
        addSlider(ctrl, "Bloom Opacity", 62);
        addSlider(ctrl, "Halation Opacity", 24);
        addColor(ctrl, "Halation Color", [1.0, 0.84, 0.62]);
        addNamedEffect(ctrl, "ADBE HUE SATURATION", "Projector Saturation");

        return ctrl;
    }

    function addExposureFlicker(sourceLayer, ctrl) {
        var exposure = addNamedEffect(sourceLayer, "ADBE Exposure2", "Projector Exposure");
        setExpression(requireProp(exposure, "Exposure"), exposureExpression(ctrl.name), "Projector Exposure");
    }

    function buildBloomLayer(sourceLayer, ctrl) {
        var bloom = sourceLayer.duplicate();
        bloom.name = sourceLayer.name + " Projector Bloom";
        bloom.moveBefore(sourceLayer);
        bloom.blendingMode = BlendingMode.SCREEN;
        bloom.audioEnabled = false;

        var blur = addNamedEffect(bloom, "ADBE Gaussian Blur 2", "Projector Bloom Blur");
        setProp(blur, "Blurriness", 38);
        setProp(blur, "Repeat Edge Pixels", true);

        bloom.opacity.setValue(62);
        setExpression(bloom.opacity, bloomOpacityExpression(ctrl.name, "Bloom Opacity", 3), "Projector Bloom Opacity");

        return bloom;
    }

    function buildHalationLayer(sourceLayer, ctrl) {
        var halation = sourceLayer.duplicate();
        halation.name = sourceLayer.name + " Projector Halation";
        halation.moveBefore(sourceLayer);
        halation.blendingMode = BlendingMode.ADD;
        halation.audioEnabled = false;

        var blur = addNamedEffect(halation, "ADBE Gaussian Blur 2", "Projector Halation Blur");
        setProp(blur, "Blurriness", 115);
        setProp(blur, "Repeat Edge Pixels", true);

        var fill = addNamedEffect(halation, "ADBE Fill", "Projector Halation Fill");
        setProp(fill, "Color", [1.0, 0.84, 0.62]);
        setExpression(requireProp(fill, "Color"), "thisComp.layer(\"" + ctrl.name + "\").effect(\"Halation Color\")(\"Color\")", "Projector Halation Color");

        halation.opacity.setValue(24);
        setExpression(halation.opacity, bloomOpacityExpression(ctrl.name, "Halation Opacity", 1.5), "Projector Halation Opacity");

        return halation;
    }

    function processLayer(comp, sourceLayer) {
        if (!(sourceLayer instanceof AVLayer) || sourceLayer.nullLayer) {
            return;
        }

        var ctrl = createController(comp, sourceLayer);
        var bloom = buildBloomLayer(sourceLayer, ctrl);
        var halation = buildHalationLayer(sourceLayer, ctrl);

        setExpression(sourceLayer.opacity, sourceOpacityExpression(ctrl.name), "Source Opacity");
        addExposureFlicker(sourceLayer, ctrl);
    }

    app.beginUndoGroup("Modern Projector Look");

    try {
        var comp = app.project.activeItem;
        if (!compIsValid(comp)) {
            fail("Open a composition and select at least one image or video layer.");
        }

        var layers = comp.selectedLayers;
        if (!layers || layers.length === 0) {
            fail("Select at least one image or video layer.");
        }

        for (var i = layers.length - 1; i >= 0; i--) {
            processLayer(comp, layers[i]);
        }
    } catch (err) {
        if (err && err.message) {
            alert("Projector script failed: " + err.message);
        }
    } finally {
        app.endUndoGroup();
    }
})();
