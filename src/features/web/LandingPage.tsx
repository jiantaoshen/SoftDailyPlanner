import { ScrollView, Text, View, useWindowDimensions} from 'react-native';
import { Button } from '../../shared/ui/ui';
import { Header } from './Header';
import { WebFrame } from './WebFrame';
import { DownloadApk } from './DownloadTemp';
import { AdaptivePlanningDiagram } from './AdaptivePlanningDiagram';
import { AndroidWidgetPreview } from './AndroidWidgetPreview';
import { apkReleaseUrl } from './releaseLink';
import type { Navigate } from './route';

type FeatureCardProps = {
    title: string;
    description: string;
};

function FeatureCard({
    title,
    description
}: FeatureCardProps) {
    return (
        <View className="gap-3 rounded-xl border border-line bg-white p-6">

            <Text className="text-[18px] font-bold text-ink">
                {title}
            </Text>

            <Text className="text-[15px] text-muted leading-6">
                {description}
            </Text>
        </View>
    );
}

export function Landing({ go }: { go: Navigate }) {

  const { width } = useWindowDimensions();
  const wide = width >= 800;

  return (
    <WebFrame chrome={<Header go={go} />}>
      <ScrollView>
        <div className={`container box-border mx-auto w-full flex flex-col gap-10 ${wide ? "p-12" : "p-6"}`}>
          {/* Hero section */}
          <View className={`gap-9 ${wide? "flex-row items-center": "flex-col items-stretch"}`}>
            <View className="flex-1 min-w-0 gap-4">
              <Text
                  accessibilityRole="header"
                  className={`font-bold text-ink ${
                      wide
                          ? "text-[54px] leading-15"
                          : "text-[38px] leading-11"
                  }`}
              >
                Make planning adaptive, not stressful.
              </Text>

              <Text className="text-[15px] text-muted leading-6">
                  SoftDailyPlanner is a personal planning
                  tool that automatically organizes your day
                  around fixed activities, task durations,
                  deadlines, and your available working hours.
              </Text>

              <Text className="text-[15px] font-medium text-ink leading-6">
                  Spend less time managing your schedule
                  and more time living your day.
              </Text>

              {/* Call to action */}
              <View className="flex-row items-center gap-3 flex-wrap">
                <Button
                  label="Try live demo"
                  variant="primary"
                  onPress={() => go('/demo')}
                />
                <DownloadApk />
              </View>

              <Text className="text-[13px] text-muted leading-5">
                  Try the online demo directly in your browser,
                  or download the Android APK from GitHub Releases.
                  No account is required for the demo.
              </Text>

              {!apkReleaseUrl ? (
                  <Text className="text-[13px] text-muted leading-5">
                      APK download link is not configured yet.
                  </Text>
              ) : null}

            </View>

            {/* Android widget preview */}
            <View className="flex-1 min-w-0">
                <AndroidWidgetPreview />
            </View>
          </View>

          {/* Adaptive planning section */}
          <View className="gap-6 border-t border-line pt-6">
            <Text
              accessibilityRole="header"
              className="text-[24px] font-bold text-ink"
            >
              You create the activities.
              SoftDailyPlanner organizes your day.
            </Text>

            <Text className="text-[15px] text-muted leading-6">
              Add your fixed activities, set deadlines and
              estimated durations for flexible tasks, and
              let the planner find available time in your day.
              You stay in control of what matters.
            </Text>

            <AdaptivePlanningDiagram />
            
            {/* Feature cards */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <FeatureCard
                  title="Focus on what's next."
                  description="The Android home screen widget shows your current and upcoming activities, without displaying past time blocks. There is no need to constantly open the app, track your time, or mark tasks as completed throughout the day."
              />

              <FeatureCard
                  title="Miss a task? Just move forward."
                  description="Unfinished tasks remain eligible for future planning as long as their deadlines have not passed. You don't need to manually rearrange your entire schedule when things don't go as planned."
              />

              <FeatureCard
                  title="Your plan is a guide, not an obligation."
                  description="Once a task's deadline has passed, it is no longer automatically scheduled, but it remains available for you to review. You decide what to complete, postpone, or leave behind."
              />
            </div>
          </View>
        </div>
      </ScrollView>
    </WebFrame>
  );
}