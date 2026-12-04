import { useState } from "react";

import { useSelector, useDispatch } from "react-redux"
import { nanoid } from "@reduxjs/toolkit";

import { addTempBaseMap, updateTempBaseMap, setBaseMapName } from "../baseMapCreatorSlice";

import { Box } from "@mui/material";

import ButtonGeneric from "Features/layout/components/ButtonGeneric"

import renderTempBaseMapImage from "../utils/renderTempBaseMapImage";
import FieldOptionKey from "Features/form/components/FieldOptionKey";
import FieldTextV2 from "Features/form/components/FieldTextV2";


export default function ButtonAddTempImage({ pdfFile, pdfDocument, blueprintScale }) {
    const dispatch = useDispatch();

    // data

    const bboxInRatio = useSelector((state) => state.baseMapCreator.bboxInRatio);
    const pageNumber = useSelector((state) => state.baseMapCreator.pageNumber);
    const rotate = useSelector((state) => state.baseMapCreator.rotate);
    const name = useSelector((state) => state.baseMapCreator.baseMapName);
    const orientation = useSelector((state) => state.baseMapCreator.orientation);

    // helpers - options

    const options = [
        { key: "AUTO", label: "Auto (1–5 Mo)", resolution: null },
        { key: "STANDARD", label: "Standard (72 DPI)", resolution: 72 },
        { key: "MEDIUM", label: "Haute qualité (150 DPI)", resolution: 150 },
        { key: "HIGH", label: "Très Haute qualité (300 DPI)", resolution: 300 },
        { key: "VERY_HIGH", label: "Qualité maximale (600 DPI)", resolution: 600 },
    ]

    // state

    const [optionKey, setOptionKey] = useState("AUTO")

    // helpers

    const canAdd = Boolean(name?.trim());

    // handlers

    async function handleClick() {
        if (!canAdd) return;
        const id = nanoid();
        const opt = options.find(o => o.key === optionKey);

        dispatch(addTempBaseMap({ id, name: `Page ${pageNumber}` }));

        const { imageFile, meterByPx, dpi } = await renderTempBaseMapImage({
            pdfFile,
            pdfDocument,
            page: pageNumber,
            bboxInRatio,
            rotate,
            blueprintScale,
            resolution: opt.resolution, // null => AUTO
        });
        dispatch(updateTempBaseMap({
            id,
            updates: { imageFile, name, meterByPx, bboxInRatio, rotate, page: pageNumber, dpi, orientation },
        }));
    }
    return <Box sx={{ display: "flex", alignItems: "center", gap: 1, flex: 1, minWidth: 0 }}>

        <Box sx={{ flex: 1, minWidth: 0 }}>
            <FieldTextV2
                value={name}
                onChange={(value) => dispatch(setBaseMapName(value))}
                label="Nom du fond de plan"
                options={{ fullWidth: true, showLabel: true }}
            />
        </Box>
        <ButtonGeneric
            label="Ajouter" onClick={handleClick}
            size="small" variant="contained"
            color="secondary"
            disabled={!canAdd}
        />
        <FieldOptionKey
            value={optionKey}
            onChange={setOptionKey}
            valueOptions={options}
        />
    </Box>
}
