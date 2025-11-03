import { NextResponse } from "next/server";

export type ItemType = "consumable" | "permanent";
export type ItemUsage = "broadenSearch" | "showClue" | "enableChoice";

export interface Item {
  id: string;
  name: string;
  description: string;
  type: ItemType;
  icon?: string; // Icon identifier for display
  usage?: ItemUsage; // What the item does when used
  usageData?: {
    // Data specific to usage type
    clueText?: string; // For "showClue"
    searchRadiusBonus?: number; // For "broadenSearch" - meters to add
    enablesChoiceId?: string; // For "enableChoice"
  };
}

export interface Choice {
  id: string;
  text: string;
  description?: string;
  nextMissionKey?: string;
  consequence?: string;
  requiresItem?: string; // Item ID required to see this choice
  givesItem?: string; // Item ID given when this choice is selected
}

export interface Mission {
  id: number;
  key: string;
  name: string;
  lng: number;
  lat: number;
  initialZoom: number;
  content: string; // HTML string for mission narrative
  puzzleNote?: string; // Optional clue/hint for puzzle-style missions
  choices?: Choice[];
  requiresChoice?: boolean;
  givesItem?: string; // Item ID given when mission is completed
}

export interface MissionData {
  missions: Mission[];
  allowedDiffMeters: number;
  items: Item[]; // All available items in the game
  branches?: Record<string, Mission[]>;
}

export async function GET() {
  try {
    // Define all items in the game
    const allItems: Item[] = [
      {
        id: "magnifying_glass",
        name: "Magnifying Glass",
        description:
          "A detective's tool. Use it to broaden your search radius by 50 meters once.",
        type: "consumable",
        usage: "broadenSearch",
        usageData: {
          searchRadiusBonus: 50,
        },
      },
      {
        id: "encrypted_note",
        name: "Encrypted Note",
        description:
          "A mysterious note found at the scene. Use it to reveal an additional clue.",
        type: "consumable",
        usage: "showClue",
        usageData: {
          clueText:
            "The location mentioned in whispers is always where history meets commerce.",
        },
      },
      {
        id: "butchers_whisper",
        name: "Butcher's Whisper",
        description:
          "Information obtained from the market butcher. Unlocks special choices.",
        type: "permanent",
        usage: "enableChoice",
        usageData: {
          enablesChoiceId: "secret_passage",
        },
      },
      {
        id: "cathedral_key",
        name: "Ancient Key",
        description: "An old key found at the cathedral. Opens hidden paths.",
        type: "permanent",
        usage: "enableChoice",
        usageData: {
          enablesChoiceId: "hidden_chamber",
        },
      },
      {
        id: "signal_booster",
        name: "Signal Booster",
        description:
          "A device that temporarily increases search accuracy. Expands radius by 75 meters.",
        type: "consumable",
        usage: "broadenSearch",
        usageData: {
          searchRadiusBonus: 75,
        },
      },
    ];

    // Define all possible missions including branching paths
    const allMissions: Mission[] = [
      {
        id: 1,
        key: "spilberk",
        name: "The Drop at Špilberk",
        lng: 16.620560836120717,
        lat: 49.204992980271726,
        initialZoom: 17.5,
        content: `An envelope changed hands near the old fortress walls. The Family wants it back.<br/><br/>
            Investigate <b>Špilberk Castle</b>. Look for clues near the upper path that faces the city. Search carefully when you're close — the answer lies in the details.`,
        puzzleNote:
          "The old fortress watches over the city. Find where its walls cast shadows at midday.",
        choices: [
          {
            id: "follow_money",
            text: "Follow the Money Trail",
            description:
              "Track where the envelope leads, chasing the financial angle.",
            nextMissionKey: "zelnak",
            givesItem: "magnifying_glass",
          },
          {
            id: "ask_witnesses",
            text: "Question the Witnesses",
            description: "Seek out those who might have seen something.",
            nextMissionKey: "petrov",
            givesItem: "encrypted_note",
          },
        ],
        requiresChoice: true,
        givesItem: "encrypted_note",
      },
      // Branch A: Money Trail Path
      {
        id: 2,
        key: "zelnak",
        name: "Whispers at Zelný trh",
        lng: 16.6096,
        lat: 49.1925,
        initialZoom: 18,
        content: `The market's noise hides quiet deals. Someone here knows something.<br/><br/>
            Investigate <b>Zelný trh</b> (Cabbage Market). Look for the heart where water flows and secrets gather. Search when you find the right spot.`,
        puzzleNote:
          "Find the heart of the market where water keeps secrets — the fountain watches all.",
        choices: [
          {
            id: "confront_butcher",
            text: "Confront the Butcher",
            description: "Go straight to the source and demand answers.",
            nextMissionKey: "hlavni",
            givesItem: "butchers_whisper",
          },
          {
            id: "watch_and_wait",
            text: "Watch and Wait",
            description: "Observe from a distance, gather more information.",
            nextMissionKey: "market_secret",
            givesItem: "signal_booster",
          },
          {
            id: "secret_passage",
            text: "Follow the Secret Passage",
            description:
              "Use the butcher's information to access hidden routes.",
            nextMissionKey: "market_secret",
            requiresItem: "butchers_whisper",
            givesItem: "signal_booster",
          },
        ],
        requiresChoice: true,
      },
      // Branch B: Witness Investigation Path
      {
        id: 3,
        key: "petrov",
        name: "Oath at Petrov",
        lng: 16.6075,
        lat: 49.1915,
        initialZoom: 18,
        content: `Beneath the bells, promises were made—and broken. The cathedral holds answers.<br/><br/>
            Investigate the <b>Cathedral of St. Peter and Paul (Petrov)</b>. Look for the terrace on the south side where shadows meet stone. Search when you're close enough.`,
        puzzleNote:
          "Where stone watches the city, south-facing secrets wait. Find where light and shadow meet.",
        choices: [
          {
            id: "trust_witness",
            text: "Trust the Witness",
            description: "Believe what they tell you and follow their lead.",
            nextMissionKey: "tugendhat",
          },
          {
            id: "investigate_deeper",
            text: "Investigate Deeper",
            description:
              "Question everything and dig into the cathedral's secrets.",
            nextMissionKey: "cathedral_mystery",
            givesItem: "cathedral_key",
          },
          {
            id: "hidden_chamber",
            text: "Enter the Hidden Chamber",
            description:
              "Use the ancient key to unlock secrets within the cathedral.",
            nextMissionKey: "cathedral_mystery",
            requiresItem: "cathedral_key",
          },
        ],
        requiresChoice: true,
      },
      {
        id: 4,
        key: "hlavni",
        name: "Ticket to Nowhere",
        lng: 16.6126,
        lat: 49.1906,
        initialZoom: 18,
        content: `Someone tried to leave town. We made sure they didn't.<br/><br/>
            Investigate <b>Brno hlavní nádraží</b> (Main Station). Look near the front plaza where travelers gather. Search when you find the right spot.`,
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
        content: `Money moves quiet in houses made of glass. Modern architecture hides old secrets.<br/><br/>
            Investigate <b>Villa Tugendhat</b>. Find the upper garden viewpoint where the city spreads below. Search carefully when you're close.`,
        puzzleNote:
          "Where glass meets garden, where modernity meets history, the answer waits.",
      },
      // Additional branching missions
      {
        id: 6,
        key: "market_secret",
        name: "Market Secret Uncovered",
        lng: 16.6096,
        lat: 49.1925,
        initialZoom: 18,
        content: `Your patience reveals a deeper conspiracy. The market is just the beginning.<br/><br/>
            Investigate the <b>Zelný trh</b> more thoroughly. The real players are still here. Look carefully.`,
        puzzleNote:
          "Sometimes the answers are hidden in plain sight among the crowds.",
      },
      {
        id: 7,
        key: "cathedral_mystery",
        name: "The Cathedral's Secret",
        lng: 16.6075,
        lat: 49.1915,
        initialZoom: 18,
        content: `The cathedral holds more than prayers. Ancient secrets connect to modern crimes.<br/><br/>
            Return to <b>Petrov Cathedral</b> and search for hidden clues in the architecture. Look where history meets stone.`,
        puzzleNote:
          "Look where stone meets stone, where history meets the present.",
      },
    ];

    const missionData: MissionData = {
      allowedDiffMeters: 150,
      items: allItems,
      missions: allMissions, // Return all missions, client can filter based on choices
      branches: {
        follow_money: allMissions.filter((m) =>
          ["zelnak", "hlavni"].includes(m.key)
        ),
        ask_witnesses: allMissions.filter((m) =>
          ["petrov", "cathedral_mystery"].includes(m.key)
        ),
        confront_butcher: allMissions.filter((m) => m.key === "hlavni"),
        watch_and_wait: allMissions.filter((m) => m.key === "market_secret"),
        trust_witness: allMissions.filter((m) => m.key === "tugendhat"),
        investigate_deeper: allMissions.filter(
          (m) => m.key === "cathedral_mystery"
        ),
      },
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

// Helper function to get missions based on player choices
export function getMissionsForPath(
  allMissions: Mission[],
  playerChoices: string[]
): Mission[] {
  // Start with initial missions
  let availableMissions = allMissions.filter((m) => m.id <= 5);

  // Add missions based on choices made
  for (const choiceId of playerChoices) {
    // This would be expanded based on your branching logic
    // For now, we'll add missions based on choice IDs
    if (choiceId === "follow_money") {
      availableMissions = availableMissions.concat(
        allMissions.filter((m) => ["zelnak", "hlavni"].includes(m.key))
      );
    } else if (choiceId === "ask_witnesses") {
      availableMissions = availableMissions.concat(
        allMissions.filter((m) => ["petrov"].includes(m.key))
      );
    }
    // Add more choice-based routing logic here
  }

  // Remove duplicates by key
  const uniqueMissions = Array.from(
    new Map(availableMissions.map((m) => [m.key, m])).values()
  );

  return uniqueMissions.sort((a, b) => a.id - b.id);
}
