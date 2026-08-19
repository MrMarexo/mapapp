import { useEffect, useState, useCallback, useMemo } from "react";
import { View, Text, ActivityIndicator, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import {
  FileText,
  Briefcase,
  ScanSearch,
  Radar,
  Loader,
  Menu,
} from "lucide-react-native";

import { Map } from "@/components/Map";
import { Button } from "@/components/Button";
import { Drawer } from "@/components/Drawer";
import {
  MissionModal,
  SearchResultModal,
  ChoiceModal,
  ChoiceActionModal,
  BackpackModal,
  LoadingModal,
  UpgradeModal,
  type UpgradeReason,
} from "@/components/Modal";
import { useGameStore, selectCurrentMission } from "@/stores/gameStore";
import { useStoryStore } from "@/stores/storyStore";
import { useAuthStore } from "@/stores/authStore";
import { syncProgress } from "@/services/progressSync";
import { useLocation, calculateDistance } from "@/hooks/useLocation";
import {
  isChoiceLocked,
  isItemEffectLocked,
  resolveChoiceStep,
  classifyCompletion,
} from "@/utils/locking";
import type { Choice, Item, SearchPopupState } from "@/types";

/**
 * Main game screen with map and mission controls
 */
export default function GameScreen() {
  const {
    story,
    isLoadingStory,
    storyError,
    currentMissionKey,
    playerItems,
    tempSearchRadiusBonus,
    loadStory,
    advanceToNextMission,
    addItem,
    removeItem,
    addChoice,
    setTempSearchRadiusBonus,
  } = useGameStore();
  const { selectedStoryKey } = useStoryStore();

  const { currentLocation, updateLocation, startWatching, stopWatching } =
    useLocation();

  // UI state
  const [isOpenModal, setIsOpenModal] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [showRadiusCircle, setShowRadiusCircle] = useState(true);
  const [showChoiceModal, setShowChoiceModal] = useState(false);
  const [pendingChoices, setPendingChoices] = useState<Choice[]>([]);
  const [showChoiceActionModal, setShowChoiceActionModal] = useState(false);
  const [choiceActionMessage, setChoiceActionMessage] = useState("");
  const [showBackpackModal, setShowBackpackModal] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  // Surfaced whenever a choice or item's effect leads into a locked mission -
  // the "hitting a locked door" moment. Deliberately mutates no game state:
  // it is only ever shown, never a step in advancing the game.
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeMissionName, setUpgradeMissionName] = useState<
    string | undefined
  >(undefined);
  const [upgradeReason, setUpgradeReason] =
    useState<UpgradeReason>("locked-door");
  // Set when the player has reached the current mission's target. Completing a
  // mission always grants its item and offers its choices, whether or not there
  // is a further unlocked mission to move on to.
  const [pendingMissionCompletion, setPendingMissionCompletion] =
    useState(false);
  const [searchPopup, setSearchPopup] = useState<SearchPopupState>({
    show: false,
    type: null,
    message: "",
  });

  // The mission currently being played - single source for every lookup below.
  // Locked missions can never surface here, so content is always present.
  const currentMission = selectCurrentMission(story, currentMissionKey);

  // Calculate allowed difference with bonus
  const allowedDiff = (story?.allowedDiffMeters ?? 150) + tempSearchRadiusBonus;

  // Current target coordinates
  const curTarget = useMemo(() => {
    if (currentMission) {
      return {
        latitude: currentMission.lat,
        longitude: currentMission.lng,
      };
    }
    return { latitude: 49.20503503574543, longitude: 16.620570086508447 };
  }, [currentMission]);

  // Get available items from player inventory
  const availableItems = useMemo(() => {
    const items = story?.items ?? [];
    return items.filter((item) => playerItems.includes(item.key));
  }, [story, playerItems]);

  // Load the selected story on mount; without one there is nothing to play
  useEffect(() => {
    if (!selectedStoryKey) {
      router.replace("/(stories)");
      return;
    }
    loadStory(selectedStoryKey);
  }, [selectedStoryKey]);

  // Follow the player while this screen is in front. Scoped to focus, and
  // torn down on blur as well as unmount - a leaked watcher keeps the GPS
  // awake after they have navigated away.
  useFocusEffect(
    useCallback(() => {
      void startWatching();
      return () => stopWatching();
    }, [startWatching, stopWatching])
  );

  // Sync on focus: returning to the game is the most common moment a phone
  // has regained signal after a walk.
  useFocusEffect(
    useCallback(() => {
      const userId = useAuthStore.getState().user?.id;
      if (!userId || !selectedStoryKey) return;

      void syncProgress(userId, selectedStoryKey).then((outcome) => {
        // "adopted" means the server held something newer and this phone's
        // work was discarded. Silently rewriting what the player is looking
        // at would be worse than telling them.
        if (outcome === "adopted") {
          void loadStory(selectedStoryKey);
          setSearchPopup({
            show: true,
            type: "failure",
            message:
              "Your progress was updated from another session, so this story has been reloaded from where you left off there.",
          });
        }
      });
    }, [selectedStoryKey, loadStory])
  );

  // Open mission modal after initial load
  useEffect(() => {
    if (story && !isLoadingStory) {
      const timer = setTimeout(() => setIsOpenModal(true), 1500);
      return () => clearTimeout(timer);
    }
  }, [story, isLoadingStory]);

  // Get initial location
  useEffect(() => {
    updateLocation();
  }, []);

  /**
   * Generate action message from choice
   */
  const generateChoiceActionMessage = useCallback((choice: Choice): string => {
    const text = choice.text.toLowerCase();

    if (text.includes("follow") || text.includes("money")) {
      return "Following the money trail...";
    }
    if (
      text.includes("witness") ||
      text.includes("question") ||
      text.includes("talk")
    ) {
      return "Talking with the witness...";
    }
    if (text.includes("confront")) {
      return "Confronting the source...";
    }
    if (
      text.includes("watch") ||
      text.includes("wait") ||
      text.includes("observe")
    ) {
      return "Observing from a distance...";
    }
    if (text.includes("trust")) {
      return "Trusting the witness...";
    }
    if (text.includes("investigate") || text.includes("deeper")) {
      return "Investigating further...";
    }

    // Default
    return choice.text + "...";
  }, []);

  /**
   * Check position against target
   */
  const checkPosition = useCallback(async () => {
    // The watch keeps currentLocation fresh, but a scan is the one moment
    // precision matters, so take a High-accuracy fix and fall back to the
    // watched one only if that fails.
    setIsSearching(true);
    let loc = (await updateLocation()) ?? currentLocation;
    setIsSearching(false);

    if (!loc) {
      setSearchPopup({
        show: true,
        type: "failure",
        message: "No location available. Please enable location and try again.",
      });
      return;
    }

    setIsSearching(true);
    await new Promise((resolve) => setTimeout(resolve, 800));

    const distance = calculateDistance(loc, curTarget);
    setIsSearching(false);

    if (distance <= allowedDiff) {
      const completion = classifyCompletion(
        story?.missions ?? [],
        currentMissionKey
      );

      let message: string;
      if (completion === "more-to-come") {
        message = "SUCCESS! Mission complete. New objective received.";
      } else if (completion === "paywall-boundary") {
        message =
          "SUCCESS! Mission complete. That was the last of this story's free missions - the rest of it is still there whenever you want it.";
      } else {
        message = "SUCCESS! You completed all missions.";
      }

      setSearchPopup({ show: true, type: "success", message });
      setPendingMissionCompletion(true);
    } else {
      setSearchPopup({
        show: true,
        type: "failure",
        message: `FAIL! You are ${Math.round(
          distance
        )}m away from the target. Need to be within ${allowedDiff}m.`,
      });
    }
  }, [
    currentLocation,
    curTarget,
    allowedDiff,
    currentMissionKey,
    story,
    updateLocation,
  ]);

  /**
   * Handle choice selection
   */
  const handleChoiceSelect = useCallback(
    (choice: Choice) => {
      // A choice leading to a locked mission is a "found the key, but the
      // door is locked" moment - the sales-earning moment the owner decided
      // to surface, not a silent dead end. Nothing about this choice is
      // recorded: the player must be free to pick a different one once they
      // dismiss the prompt, so pendingChoices/showChoiceModal are untouched.
      if (story && isChoiceLocked(choice, story.missions)) {
        const target = story.missions.find(
          (m) => m.key === choice.nextMissionKey
        );
        setShowChoiceModal(false);
        setUpgradeMissionName(target?.name);
        setUpgradeReason("locked-door");
        setShowUpgradeModal(true);
        return;
      }

      addChoice(choice.id);

      if (choice.givesItem) {
        addItem(choice.givesItem);
      }

      setShowChoiceModal(false);
      setPendingChoices([]);

      let nextKey: string | null = null;

      // A choice may only send the player to a mission they own
      if (choice.nextMissionKey && story) {
        const target = story.missions.find(
          (m) => m.key === choice.nextMissionKey
        );
        if (target && !target.locked) {
          useGameStore.getState().setCurrentMissionKey(target.key);
          nextKey = target.key;
        }
      } else {
        // advanceToNextMission no-ops at the end of the unlocked run, so an
        // unchanged key means "did not advance" - leave nextKey null so the
        // mission modal does not reopen on the mission just completed.
        const keyBefore = useGameStore.getState().currentMissionKey;
        advanceToNextMission();
        const keyAfter = useGameStore.getState().currentMissionKey;
        if (keyAfter !== keyBefore) {
          nextKey = keyAfter;
        }
      }

      const actionMessage = generateChoiceActionMessage(choice);
      setChoiceActionMessage(actionMessage);
      setShowChoiceActionModal(true);

      setTimeout(() => {
        setShowChoiceActionModal(false);
        if (nextKey !== null) {
          setIsOpenModal(true);
        }
      }, 1500);
    },
    [
      story,
      addChoice,
      addItem,
      advanceToNextMission,
      generateChoiceActionMessage,
    ]
  );

  /**
   * Handle item usage
   */
  const handleUseItem = useCallback(
    (item: Item) => {
      if (!item.usage || !story) return;

      // The item's effect is a door only a paid mission opens - the same
      // sales-earning moment as a locked choice, and just as deliberately
      // mutates nothing: the item stays in the backpack, unconsumed.
      if (isItemEffectLocked(item, story.missions)) {
        setShowBackpackModal(false);
        setUpgradeMissionName(undefined);
        setUpgradeReason("locked-door");
        setShowUpgradeModal(true);
        return;
      }

      // Consumed only below, once its effect has actually applied - never
      // for an item whose effect this switch does not reach or does not act
      // on, so nothing is destroyed for nothing.
      let effectApplied = false;

      switch (item.usage) {
        case "broadenSearch":
          if (item.usageData?.searchRadiusBonus) {
            setTempSearchRadiusBonus(item.usageData.searchRadiusBonus);
            setSearchPopup({
              show: true,
              type: "success",
              message: `Search radius increased by ${item.usageData.searchRadiusBonus}m!`,
            });
            setTimeout(() => setTempSearchRadiusBonus(0), 60000);
            effectApplied = true;
          }
          break;
        case "showClue":
          if (item.usageData?.clueText) {
            setSearchPopup({
              show: true,
              type: "success",
              message: `🔍 Clue: ${item.usageData.clueText}`,
            });
            effectApplied = true;
          }
          break;
        case "enableChoice":
          setSearchPopup({
            show: true,
            type: "success",
            message: "Item effect is already active!",
          });
          effectApplied = true;
          break;
      }

      if (item.type === "consumable" && effectApplied) {
        removeItem(item.key);
      }

      setShowBackpackModal(false);
    },
    [story, removeItem, setTempSearchRadiusBonus]
  );

  /**
   * Close search popup
   */
  const closePopup = useCallback(() => {
    setSearchPopup({ show: false, type: null, message: "" });

    if (!pendingMissionCompletion) return;
    setPendingMissionCompletion(false);

    // Completing the mission is what grants its item and offers its choices.
    // This runs even on the last unlocked mission, which for a free player is
    // the paywall boundary rather than the end of the story - otherwise that
    // mission's item and mechanics would be unreachable.
    if (currentMission?.givesItem) {
      addItem(currentMission.givesItem);
    }

    if (currentMission?.choices && currentMission.choices.length > 0) {
      const step = resolveChoiceStep(
        currentMission.choices,
        playerItems,
        story?.items ?? []
      );

      // handleChoiceSelect advances once a choice is made. When no choice is
      // takeable there is nothing to wait for, so fall through and advance -
      // stopping here would strand the player on a completed mission.
      if (step.kind === "choose") {
        setPendingChoices(step.choices);
        setShowChoiceModal(true);
        return;
      }
    }

    // Only surface the next mission if there actually is one
    const keyBefore = useGameStore.getState().currentMissionKey;
    advanceToNextMission();
    if (useGameStore.getState().currentMissionKey !== keyBefore) {
      setIsOpenModal(true);
      return;
    }

    // Nowhere to advance to. When the reason is the paywall rather than the
    // end of the story, this is the second sales moment the owner asked for:
    // the player has just finished everything they own. The drawer's "Story
    // details" keeps the locked mission list reachable after they dismiss it.
    if (
      classifyCompletion(story?.missions ?? [], keyBefore) ===
      "paywall-boundary"
    ) {
      setUpgradeMissionName(undefined);
      setUpgradeReason("run-complete");
      setShowUpgradeModal(true);
    }
  }, [
    pendingMissionCompletion,
    currentMission,
    story,
    playerItems,
    addItem,
    advanceToNextMission,
  ]);

  // Render mission content with HTML support
  const renderMissionContent = () => {
    const mission = currentMission;
    if (!mission) return null;

    // Simple HTML to text conversion for React Native
    const content = mission.content
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<b>/gi, "")
      .replace(/<\/b>/gi, "")
      .replace(/<[^>]*>/g, "");

    return (
      <View>
        <Text className="text-map-white leading-6">{content}</Text>
        {mission.puzzleNote && (
          <View className="mt-4 p-3 rounded border border-yellow-500 bg-yellow-900/20">
            <Text className="text-yellow-300 text-sm font-semibold mb-1">
              🔍 Puzzle Hint:
            </Text>
            <Text className="text-yellow-200 text-sm italic">
              {mission.puzzleNote}
            </Text>
          </View>
        )}
        {story && (
          <Text className="mt-4 text-sm text-map-white/70">{story.title}</Text>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-map-blue" edges={["top"]}>
      {/* Mission Modal */}
      <MissionModal
        isOpen={isOpenModal}
        onClose={() => setIsOpenModal(false)}
        missionName={currentMission?.name}
      >
        {isLoadingStory ? (
          <View className="items-center justify-center p-4">
            <ActivityIndicator color="#60a5fa" />
            <Text className="ml-2 text-blue-200 mt-2">Loading mission...</Text>
          </View>
        ) : storyError ? (
          <View className="p-4">
            <Text className="text-red-200">
              Error loading mission: {storyError}
            </Text>
          </View>
        ) : currentMission ? (
          renderMissionContent()
        ) : (
          <View className="p-4">
            <Text className="text-gray-300">No mission data available</Text>
          </View>
        )}
      </MissionModal>

      {/* Search Result Modal */}
      <SearchResultModal
        isOpen={searchPopup.show}
        type={searchPopup.type}
        message={searchPopup.message}
        onClose={closePopup}
      />

      {/* Choice Modal */}
      <ChoiceModal
        isOpen={showChoiceModal}
        choices={pendingChoices}
        missions={story?.missions ?? []}
        onChoiceSelect={handleChoiceSelect}
        title="Choose Your Path"
      />

      {/* Upgrade Modal - surfaced when a choice or item's effect leads into a
          locked mission, and when the last free mission of a story is
          finished. Dismissing it reopens the choice modal when there were
          still pending choices to pick from. */}
      <UpgradeModal
        isOpen={showUpgradeModal}
        onClose={() => {
          setShowUpgradeModal(false);
          if (pendingChoices.length > 0) {
            setShowChoiceModal(true);
          }
        }}
        missionName={upgradeMissionName}
        reason={upgradeReason}
      />

      {/* Choice Action Modal */}
      <ChoiceActionModal
        isOpen={showChoiceActionModal}
        message={choiceActionMessage}
      />

      {/* Backpack Modal */}
      <BackpackModal
        isOpen={showBackpackModal}
        items={availableItems}
        onClose={() => setShowBackpackModal(false)}
        onUseItem={handleUseItem}
      />

      {/* Loading Modals */}
      <LoadingModal isOpen={isSearching} message="Searching the area..." />

      {/* Drawer */}
      <Drawer isOpen={showDrawer} onClose={() => setShowDrawer(false)} />

      {/* Header */}
      <View className="px-4 pt-2 pb-3 flex-row items-center justify-between">
        <Text
          numberOfLines={1}
          className="flex-1 pl-4 font-handwriting text-4xl font-bold text-map-white"
        >
          Mapventure
        </Text>
        <TouchableOpacity onPress={() => setShowDrawer(true)} hitSlop={8}>
          <Menu size={28} color="#f2e5d5" />
        </TouchableOpacity>
      </View>

      {/* Map Container */}
      <View className="flex-1 px-4 pb-4">
        <Map
          currentLocation={currentLocation}
          showRadiusCircle={showRadiusCircle}
          allowedDiff={allowedDiff}
        />
      </View>

      {/* Action Buttons - in normal flow, so the opaque bar can never overlap
          the map's bottom edge (where MapLibre draws logo + attribution)
          regardless of the device's safe-area inset. */}
      <View className="px-4 pb-2 pt-2 bg-map-blue">
        <SafeAreaView edges={["bottom"]}>
          <View className="flex-row justify-between gap-2">
            <Button onPress={() => setIsOpenModal(true)}>
              <FileText size={20} color="#f2e5d5" />
            </Button>

            <Button onPress={() => setShowBackpackModal(true)}>
              <Briefcase size={20} color="#f2e5d5" />
            </Button>

            <Button onPress={checkPosition} disabled={isSearching}>
              {isSearching ? (
                <Loader size={20} color="#f2e5d5" />
              ) : (
                <ScanSearch size={20} color="#f2e5d5" />
              )}
            </Button>


            <Button onPress={() => setShowRadiusCircle(!showRadiusCircle)}>
              <Radar
                size={20}
                color={showRadiusCircle ? "#60a5fa" : "#f2e5d5"}
              />
            </Button>
          </View>
        </SafeAreaView>
      </View>
    </SafeAreaView>
  );
}
