// Get the die face
// Find the undropped d10
let roll = {
  ...data.roll,
  dice: [...(data?.roll?.dice || [])],
  total: data?.roll?.total !== undefined ? data?.roll?.total : 0,
};
const d10 = (roll?.dice || []).find(
  (d) => d.type === 10 && d.reason !== "dropped"
);

// Preserve modifiers and metadata
const metadata = data?.roll?.metadata;
const modifiers = metadata?.modifiers || [];
const skillName = metadata?.rollName;
const tooltip = `Skill Roll for ${skillName}`;
const overrideDescription = metadata?.overrideDescription;
const defenderSkill = metadata?.defenderSkill;
const roleAbility = metadata?.roleAbility;
const isSeriouslyWounded = metadata?.isSeriouslyWounded || false;
const isMortallyWounded = metadata?.isMortallyWounded || false;
const recordLinks = metadata?.recordLinks || [];
const dvTable = metadata?.dvTable;
const fumbleRecovery = metadata?.fumbleRecovery || false;
const animation = metadata?.animation;
const tokenId = metadata?.tokenId;
const targetId = metadata?.targetId;

// If we used luck, we need to remove it from the token that rolled
// Only when the Luck row was left ticked in the roll prompt
const usedLuck = wasLuckUsed(modifiers);
if (usedLuck && record !== undefined && record !== null) {
  api.setValues({
    [`data.nextRoll`]: 0,
  });
}

const dv = metadata?.dv;
const rollUnderOrEqual = metadata?.rollUnderOrEqual;

// Explode roll in 10 or 1, unless it is a rollUnderOrEqual roll
if (
  !rollUnderOrEqual &&
  d10.value === 10 &&
  !metadata.critSuccess &&
  !metadata.critFail
) {
  api.roll(
    `1d10`,
    {
      ...metadata,
      priorRoll: roll,
      critSuccess: true,
    },
    "skill"
  );
} else if (
  !rollUnderOrEqual &&
  d10.value === 1 &&
  !metadata.critSuccess &&
  !metadata.critFail &&
  !fumbleRecovery
) {
  // On 1, roll again with - 1d10 (unless we have fumble recovery)
  api.roll(
    `1d10`,
    {
      ...metadata,
      priorRoll: roll,
      critFail: true,
    },
    "skill"
  );
} else {
  const tags = [];

  if (metadata.isAttack) {
    tags.push({
      name: "Attack",
      tooltip: "This skill check was used to make a melee attack.",
    });
  }

  if (metadata.abilityName) {
    tags.push({
      name: `Ability: ${metadata.abilityName}`,
      tooltip: `This skill check was rolled as part of the ${metadata.abilityName} ability.`,
    });
  }

  if (metadata.priorRoll && metadata.priorRoll.tags) {
    tags.push(...metadata.priorRoll.tags);
  }

  if (metadata.targetedLocation === "head" && metadata.isAttack) {
    tags.push({
      name: `Head Shot`,
      tooltip: `At a max of 1 ROF, the attack was aimed at the Head.`,
    });
  } else if (metadata.targetedLocation === "hand") {
    tags.push({
      name: `Hand Shot`,
      tooltip: `At a max of 1 ROF, the attack was aimed at the Hand.`,
    });
  } else if (metadata.targetedLocation === "leg") {
    tags.push({
      name: `Leg Shot`,
      tooltip: `At a max of 1 ROF, the attack was aimed at the Leg.`,
    });
  }

  if (metadata.critSuccess) {
    tags.push({
      name: "Critical Success",
      tooltip: "The roll was a Critical Success.",
    });
    // Merge in the new roll with the prior roll
    roll = {
      ...metadata.priorRoll,
      dice: [...metadata.priorRoll.dice, ...roll.dice],
      total: metadata.priorRoll.total + roll.total,
      modifier: metadata.priorRoll.modifier,
    };
    // Render the second d10 as green
    roll.dice[1].customColor = "green";
  } else if (metadata.critFail) {
    tags.push({
      name: "Critical Failure",
      tooltip: "The roll was a Critical Failure.",
    });
    roll = {
      ...metadata.priorRoll,
      dice: [...metadata.priorRoll.dice, ...roll.dice],
      total: metadata.priorRoll.total - roll.total,
      modifier: metadata.priorRoll.modifier,
    };
    // Make sure we render the second d10 as negative
    roll.dice[1].isNegative = true;
  }

  let message = "";

  // Report on the total, and accumulate modifiers
  tags.push({
    name: skillName,
    tooltip,
  });

  if (isMortallyWounded) {
    tags.push({
      name: "Mortally Wounded",
      tooltip: "Mortally wounded incurs a -4 penalty to all actions.",
    });
  } else if (isSeriouslyWounded) {
    tags.push({
      name: "Seriously Wounded",
      tooltip: "Seriously wounded incurs a -2 penalty to all actions.",
    });
  }

  if (overrideDescription) {
    message = overrideDescription;
  }

  // If a DV check is provided, we check it
  if (dv !== undefined && dv !== null) {
    // Success or failure if DV was defined
    let success = false;
    if (rollUnderOrEqual) {
      // Some abilities you roll under or equal to the DV to succeed
      success = roll.total <= dv;
    } else {
      // In Cyberpunk RED, you normally need to roll higher than the DV to succeed
      success = roll.total > dv;
    }

    if (success) {
      message = `\n\**[center][color=green]Success[/color] (vs DV ${dv})[/center]**\n${message}`;
    } else {
      message = `\n\n**[center][color=red]Failure[/color] (vs DV ${dv})[/center]**\n${message}`;
    }
  }
  // Else if a defender skill was provided we add a macro to roll it with this total as the DV
  else if (defenderSkill) {
    const skillRollButton = `\`\`\`Roll_${defenderSkill.replace(/ /g, "_")}
    const selectedTokens = api.getSelectedOrDroppedToken();
    selectedTokens.forEach(token => {
      // Pass along the total of this roll as the DV for the skill check
      const skillCheckMetadata = {
        isDodge: false,
        dv: ${roll.total},
        defenderSkill: "${defenderSkill}",
        roleAbility: "${roleAbility}",
      };

      // Special case for Interface
      if ('${defenderSkill}' === "Interface or DEF") {
        // Find NET Runner rank
        const roles = token.data?.roles || [];
        const netrunnerRole = roles.find(role => role.data?.panel === "netrunner");
        // 'interface' is a strict-mode reserved word; use interfaceLevel instead.
        let interfaceLevel = netrunnerRole?.data?.rank || 0;

        // Programs use DEF
        let rollName = "Interface";
        const isProgramOrIce = token.data?.type === "program" || token.data?.type === "black ice";
        if (isProgramOrIce) {
          rollName = "DEF";
          interfaceLevel = token.data?.def || 0;
        }

        performSkillRoll(token, rollName, {
          isDodge: false,
          dv: ${roll.total},
          roleAbility: "Netrunner",
          defenderSkill: rollName,
          abilityName: rollName,
          skillLevel: interfaceLevel,
        });
      }
      // Special case for Encounter ICE
      else if ('${defenderSkill}' === "SPD") {
        // Black Ice use SPD
        let rollName = "SPD";
        let skillLevel = 0;
        const isBlackIce = token.data?.type === "black ice";
        if (isBlackIce) {
          skillLevel = token.data?.spd || 0;
        }

        performSkillRoll(token, rollName, {
          isDodge: false,
          dv: ${roll.total},
          roleAbility: "Netrunner",
          defenderSkill: rollName,
          abilityName: rollName,
          skillLevel: skillLevel,
        });
      } 
      // Special case for Slide
      else if ('${defenderSkill}' === "PER") {
         // Black Ice use PER
        let rollName = "PER";
        let skillLevel = 0;
        const isBlackIce = token.data?.type === "black ice";
        if (isBlackIce) {
          skillLevel = token.data?.per || 0;
        }

        performSkillRoll(token, rollName, {
          isDodge: false,
          dv: ${roll.total},
          roleAbility: "Netrunner",
          defenderSkill: rollName,
          abilityName: rollName,
          skillLevel: skillLevel,
        });
      }
      else {
        performSkillRoll(token, "${defenderSkill}", skillCheckMetadata);
      }
    }); 
  \`\`\``;
    message += `\n${skillRollButton}`;
  }

  // If a DV table was provided, we check our roll against all the DVs and find the greatest one that is less than our roll
  if (dvTable) {
    // First sort the table by DV in descending order
    const sortedTable = [...dvTable].sort((a, b) => b.dv - a.dv);
    // Then find the first (greatest) DV that is less than our roll
    const result = sortedTable.find((result) => result.dv < roll.total);
    const type = result?.type;
    const resultText = result?.result;
    if (result) {
      message = `\n\n**[center][color=green]Success[/color] (vs DV ${result.dv})[/center]**\n${message}`;
      message += `\n\n${
        type === "rumor"
          ? `[color=blue]Rumor: ${resultText}[/color]`
          : `[color=blue]${resultText}[/color]`
      }`;
    } else {
      message = `\n\n**[center][color=red]Failure[/color][/center]**\n${message}`;
    }
  }

  api.sendMessage(message, roll, recordLinks, tags);

  if (animation && tokenId) {
    api.playAnimation(animation, tokenId, targetId);
  }
}
