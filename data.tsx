import { type ReactNode } from "react";

export const MARKERS: Record<
  "brno",
  { lng: number; lat: number; initialZoom: number; id: number }
> = {
  brno: {
    lng: 16.599733438634217,
    lat: 49.19452002111913,
    initialZoom: 17.5,
    id: 1,
  },
};

export const HINTS: Record<"brno", { node: ReactNode; id: 1 }> = {
  brno: {
    id: 1,
    node: (
      <p>
        A guy walks up to you on the street, gives you a piece of paper and runs
        away. The paper says:
        <br />
        <br />
        <i>
          Amidst Moravian hills it lies,
          <br />
          History&apos;s echo, modern guise.
          <br />
          Second in Czechia&apos;s embrace,
          <br />
          A city of charm, where ages trace.
          <br />
          <br />
          There on a hill, towering old,
          <br />
          Stories in its walls enfold.
          <br />
          Secrets whispered in the air,
          <br />
          Greatest fortune awaits you there.
          <br />
        </i>
        <i>
          Amidst Moravian hills it lies,
          <br />
          History&apos;s echo, modern guise.
          <br />
          Second in Czechia&apos;s embrace,
          <br />
          A city of charm, where ages trace.
          <br />
          <br />
          There on a hill, towering old,
          <br />
          Stories in its walls enfold.
          <br />
          Secrets whispered in the air,
          <br />
          Greatest fortune awaits you there.
          <br />
        </i>
        <i>
          Amidst Moravian hills it lies,
          <br />
          History&apos;s echo, modern guise.
          <br />
          Second in Czechia&apos;s embrace,
          <br />
          A city of charm, where ages trace.
          <br />
          <br />
          There on a hill, towering old,
          <br />
          Stories in its walls enfold.
          <br />
          Secrets whispered in the air,
          <br />
          Greatest fortune awaits you there.
          <br />
        </i>
        <br />
        You decide to find this place.
        <br />
        <br />
        <i>*try to use hints in the poem to find the exact spot on the map*</i>
      </p>
    ),
  },
};
