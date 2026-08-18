import { View, Text, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import { Lock } from 'lucide-react-native';
import { ModalWrapper } from './ModalWrapper';
import { isChoiceLocked } from '@/utils/locking';
import type { Choice, StoryMission } from '@/types';

interface ChoiceModalProps {
  isOpen: boolean;
  choices: Choice[];
  missions: StoryMission[];
  onChoiceSelect: (choice: Choice) => void;
  title?: string;
}

/**
 * Modal for displaying and selecting mission choices. A choice whose
 * `nextMissionKey` leads to a locked mission is still tappable - tapping it
 * is what surfaces the upgrade prompt - but is marked ahead of time (grey +
 * lock icon, matching MissionRow) so the player knows which option needs the
 * full game before they tap it.
 */
export function ChoiceModal({
  isOpen,
  choices,
  missions,
  onChoiceSelect,
  title = 'Choose Your Path',
}: ChoiceModalProps) {
  const { height } = useWindowDimensions();

  if (!isOpen || choices.length === 0) return null;

  return (
    <ModalWrapper isOpen={isOpen} center>
      <View
        className="bg-map-blue border border-map-white/50 rounded-lg mx-4 p-6"
        style={{ maxHeight: height * 0.75, minWidth: 320, maxWidth: 450 }}
      >
        {/* Title */}
        <Text className="text-xl font-semibold text-white mb-2">{title}</Text>
        <Text className="text-sm text-map-white/80 mb-4">
          Your choice will determine where the adventure leads next.
        </Text>

        {/* Choices */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          className="flex-shrink"
        >
          <View className="gap-3">
            {choices.map((choice) => {
              const locked = isChoiceLocked(choice, missions);
              return (
                <TouchableOpacity
                  key={choice.id}
                  onPress={() => onChoiceSelect(choice)}
                  activeOpacity={0.7}
                  className={
                    locked
                      ? 'p-4 rounded-lg border border-map-white/10 bg-map-white/5'
                      : 'p-4 rounded-lg border border-map-white/30 bg-map-blue/50 active:border-map-green-200 active:bg-map-blue/70'
                  }
                >
                  <View className="flex-row items-center justify-between gap-2">
                    <Text
                      className={
                        locked
                          ? 'flex-1 font-semibold text-map-white/40'
                          : 'flex-1 font-semibold text-white'
                      }
                    >
                      {choice.text}
                    </Text>
                    {locked && <Lock size={16} color="#6b7280" />}
                  </View>
                  {choice.description && (
                    <Text
                      className={
                        locked
                          ? 'mt-2 text-sm text-map-white/30'
                          : 'mt-2 text-sm text-map-white/70'
                      }
                    >
                      {choice.description}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </View>
    </ModalWrapper>
  );
}

