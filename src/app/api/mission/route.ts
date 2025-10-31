import { NextResponse } from "next/server";

export interface Mission {
  id: number;
  key: string;
  name: string;
  lng: number;
  lat: number;
  initialZoom: number;
  content: string; // HTML string for mission narrative
  showTarget: boolean; // show the target marker on the map
  puzzleNote?: string; // optional extra hint for puzzle-style missions
}

export interface MissionData {
  missions: Mission[];
  allowedDiffMeters: number;
}

export async function GET() {
  try {
    const missionData: MissionData = {
      allowedDiffMeters: 150,
      missions: [
        {
          id: 1,
          key: "spilberk",
          name: "The Drop at Špilberk",
          // lng: 16.599733438634217,
          // lat: 49.19452002111913,
          lng: 16.620560836120717,
          lat: 49.204992980271726,
          initialZoom: 17.5,
          content: `An envelope changed hands near the old fortress walls. The Family wants it back.<br/><br/>
            Go to <b>Špilberk Castle</b>. When you reach the upper path facing the city, search the area. If you're close enough, you'll get the next lead.`,
          showTarget: true,
        },
        {
          id: 2,
          key: "zelnak",
          name: "Whispers at Zelný trh",
          lng: 16.6096,
          lat: 49.1925,
          initialZoom: 18,
          content: `The market's noise hides quiet deals. A butcher saw the handoff.<br/><br/>
            Head to <b>Zelný trh</b> (Cabbage Market). Find the fountain. When you're there, search. If the Family approves, you'll move on.`,
          showTarget: false,
          puzzleNote:
            "Find the heart of the market where water keeps secrets — the fountain watches all.",
        },
        {
          id: 3,
          key: "petrov",
          name: "Oath at Petrov",
          lng: 16.6075,
          lat: 49.1915,
          initialZoom: 18,
          content: `Beneath the bells, promises were made—and broken.<br/><br/>
            Go to the <b>Cathedral of St. Peter and Paul (Petrov)</b>. Reach the terrace on the south side. Search the area to prove you were there.`,
          showTarget: true,
        },
        {
          id: 4,
          key: "hlavni",
          name: "Ticket to Nowhere",
          lng: 16.6126,
          lat: 49.1906,
          initialZoom: 18,
          content: `Someone tried to leave town. We made sure they didn't.<br/><br/>
            Go to <b>Brno hlavní nádraží</b> (Main Station) near the front plaza. Search the area when you arrive.`,
          showTarget: false,
          puzzleNote:
            "Steel veins, rolling thunder — where journeys begin, the truth stands still.",
        },
        {
          id: 5,
          key: "tugendhat",
          name: "Glass House Secrets",
          lng: 16.6131,
          lat: 49.2077,
          initialZoom: 17.5,
          content: `Money moves quiet in houses made of glass.<br/><br/>
            Head to <b>Villa Tugendhat</b> upper garden viewpoint. When you're there, search to close the loop.`,
          showTarget: true,
        },
      ],
    };

    return NextResponse.json(missionData);
  } catch (error) {
    console.error("Error fetching mission data:", error);
    return NextResponse.json(
      { error: "Failed to fetch mission data" },
      { status: 500 }
    );
  }
}
