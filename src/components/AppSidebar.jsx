import { useState, useEffect } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarGroupContent,
  SidebarFooter,
} from "@/components/ui/sidebar.jsx";
import Parameters from "@/components/Parameters";
import { fetchBackendVersion } from "@/utils/fetchUtils";
import { parseBackendVersion } from "@/utils/utils";
import NavMenu from "@/components/NavMenu";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { isScientificNightlyDigest } from "@/utils/appConfig";
import RubinIcon from "../assets/RubinIcon.svg";
import packageJson from "../../package.json";

/**
 * The app's sidebar: the night and telescope controls (`Parameters`), the
 * page navigation, and a footer with the frontend's version and links to the
 * frontend and backend release notes. The backend version comes from its
 * `version` endpoint. In the Scientific Nightly Digest the footer also links
 * to the LSST Community Forum.
 */
export function AppSidebar({ ...props }) {
  const [backendVersion, setBackendVersion] = useState("develop");
  useEffect(() => {
    const abortController = new AbortController();
    fetchBackendVersion(abortController.signal).then((backendVersionString) => {
      const parsedVersion = parseBackendVersion(backendVersionString);
      setBackendVersion(parsedVersion);
    });
    return () => {
      abortController.abort();
    };
  }, []);

  const frontendVersionIsDevelop = packageJson.version === "develop";
  const backendVersionIsDevelop = backendVersion === "develop";

  const frontendReleaseNotesHref =
    "https://github.com/lsst-ts/ts_logging_frontend" +
    `/blob/${
      !frontendVersionIsDevelop ? `v${packageJson.version}` : "develop"
    }/doc/version_history.rst`;

  const backendReleaseNotesHref =
    "https://github.com/lsst-ts/ts_logging_and_reporting" +
    `/blob/${
      !backendVersionIsDevelop ? `v${backendVersion}` : "develop"
    }/doc/version_history.rst`;

  return (
    <Sidebar variant="sidebar">
      <SidebarHeader className="px-6 py-8">
        <div className="flex flex-row justify-center gap-2">
          <img
            src={RubinIcon}
            className="w-18 h-auto"
            alt="Rubin Observatory icon"
          />
          <h1 className="flex flex-col justify-between text-white text-3xl uppercase text-left">
            <span className="font-extrabold">Nightly</span>
            <span className="tracking-[5px]">Digest</span>
          </h1>
        </div>
      </SidebarHeader>
      <SidebarContent className="px-7">
        <SidebarGroup>
          <SidebarGroupContent>
            <Parameters
              dayobs={props.dayobs}
              onDayobsChange={props.onDayobsChange}
              noOfNights={props.noOfNights}
              onNoOfNightsChange={props.onNoOfNightsChange}
              instrument={props.instrument}
              onInstrumentChange={props.onInstrumentChange}
            />
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup className="pt-10">
          <SidebarGroupContent>
            <NavMenu />
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="pl-10 pr-8 py-8">
        <div className="text-xs text-gray-500">
          {isScientificNightlyDigest && (
            <p className="pb-3">
              <Tooltip>
                <TooltipTrigger asChild>
                  <a
                    className="text-blue-500 hover:underline"
                    target="_blank"
                    href="https://community.lsst.org/c/support"
                  >
                    Rubin Community Forum
                  </a>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-xs">
                  Questions? Please ask in the Support category of the Rubin
                  Community Forum, and Rubin staff will respond.
                </TooltipContent>
              </Tooltip>
            </p>
          )}
          <p>
            Nightly Digest{" "}
            <strong>
              {!frontendVersionIsDevelop
                ? `v${packageJson.version}`
                : "develop"}{" "}
              ({packageJson.lastUpdated})
            </strong>
          </p>
          <p>
            Release Notes{" "}
            <a
              className="text-blue-500 hover:underline"
              target="_blank"
              href={frontendReleaseNotesHref}
            >
              Frontend
            </a>
            {" | "}
            <a
              className="text-blue-500 hover:underline"
              target="_blank"
              href={backendReleaseNotesHref}
            >
              Backend
            </a>
          </p>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
