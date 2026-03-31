require('dotenv').config()

const { Telegraf, Markup } = require('telegraf')
const { PrismaClient } = require('@prisma/client')
const ADMIN_ID = "258578371"

const bot = new Telegraf(process.env.BOT_TOKEN)
const prisma = new PrismaClient()

console.log("🤖 Bot has started...")

async function getOrCreateUser(ctx) {
  const telegramId = ctx.from.id.toString()

  let user = await prisma.user.findUnique({
    where: { telegramId }
  })

  if (!user) {
    user = await prisma.user.create({
      data: { telegramId }
    })
  }

  return user
}

async function getCampaign(campaignId) {
  return prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { pledges: true }
  })
}

function calculateShare(targetAmount, pledgers) {
  if (!targetAmount) {
    console.error("⚠️ targetAmount is undefined")
    return "targetAmount is undefined"
  }

  if (pledgers === 0) return targetAmount.toFixed(2) // If no pledgers, share = full target
  return (targetAmount / pledgers).toFixed(2)
}

bot.start(async (ctx) => {
  const payload = ctx.startPayload
  console.log("Payload received:", payload)

  if (!payload) return ctx.reply("Welcome! Please open a campaign link.")

  const parts = payload.split("_")
  const campaignId = parseInt(parts[1])

  if (isNaN(campaignId)) return ctx.reply("Invalid campaign ID")

  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { pledges: true }
  })

  if (!campaign) return ctx.reply("Campaign not found")

  if (campaign.status === "ACTIVE") {
    return ctx.reply(
      `${campaign.title}`,
      Markup.inlineKeyboard([
        [Markup.button.callback("ℹ️ Info", `info_${campaignId}`)],
        [Markup.button.callback("✅ Commit Pledge", `commit_${campaignId}`)],
        [Markup.button.callback("❌ Remove Pledge", `remove_${campaignId}`)]
      ])
    )
  } else {
    return ctx.reply(
      `Campaign Closed`,
      Markup.inlineKeyboard([
        [Markup.button.callback("ℹ️ Info", `info_${campaignId}`)]
      ])
    )
  }
})

function getTimeRemaining(deadline) {
  const now = new Date()
  const diffMs = new Date(deadline) - now

  if (diffMs <= 0) return "Closing soon"

  const minutes = Math.floor(diffMs / (1000 * 60))
  const hours = Math.floor(minutes / 60)

  if (hours > 0) return `${hours}h ${minutes % 60}m`
  return `${minutes}m`
}

bot.action(/info_(\d+)/, async (ctx) => {
  const campaignId = parseInt(ctx.match[1])
  const campaign = await getCampaign(campaignId)

  if (!campaign) return ctx.reply("Campaign not found.")

  const totalPledgers = campaign.pledges.length
  const share = calculateShare(campaign.targetAmount, totalPledgers)
  const timeLeft = getTimeRemaining(campaign.deadline)
  const remaining = getRemainingPledgers (campaign.targetAmount, campaign.maxContributionCap, totalPledgers)
  const newshare = calculateShare(campaign.targetAmount, totalPledgers+1)

  try {
    await prisma.pledge.create({
      data: {
        userId: user.id,
        campaignId
      }
    })
  } catch (err) {
    return ctx.reply(
      `📊 Current Pledgers: ${totalPledgers}\n` +
      `💰 Your share if you join now: $${newshare}\n\n` +
      `⏳ Time left: ${timeLeft}\n` +
      `👥 ${remaining} more needed to succeed`
    )

  await ctx.reply(
      `📊 Current Pledgers: ${totalPledgers}\n` +
      `💰 YYour current share: $${share}\n\n` +
      `⏳ Time left: ${timeLeft}\n` +
      `👥 ${remaining} more needed to succeed`
    )
  }
})

bot.action(/commit_(\d+)/, async (ctx) => {
  const campaignId = parseInt(ctx.match[1])
  const user = await getOrCreateUser(ctx)

  try {
    await prisma.pledge.create({
      data: {
        userId: user.id,
        campaignId
      }
    })
  } catch (err) {
    return ctx.reply("⚠️ You already pledged.")
  }

  const campaign = await getCampaign(campaignId)
  const totalPledgers = campaign.pledges.length

  const currentShare = calculateShare(
    campaign.targetAmount,
    totalPledgers
  )

  const futureShare = calculateShare(
    campaign.targetAmount,
    totalPledgers + 5
  )

  await ctx.reply(
    `🎉 You pledged!\n\n` +
    `Current Pledgers: ${totalPledgers}\n` +
    `Your share: $${currentShare}\n\n` +
    `If 5 more join: $${futureShare}\n\n` +
    `Rate your experience (1–5)`
  )
})

bot.action(/remove_(\d+)/, async (ctx) => {
  const campaignId = parseInt(ctx.match[1])
  const user = await getOrCreateUser(ctx)

  await prisma.pledge.deleteMany({
    where: {
      userId: user.id,
      campaignId
    }
  })

  await ctx.reply("Sorry to see you go 😢\nWhy did you remove your pledge?")
})

async function getUserPledges(userId) {
  return prisma.pledge.findMany({
    where: { userId },
    include: {
      campaign: {
        include: {
          pledges: true
        }
      }
    }
  })
}

bot.command('active', async (ctx) => {
  const user = await getOrCreateUser(ctx)

  const pledges = await prisma.pledge.findMany({
    where: { userId: user.id },
    include: {
      campaign: {
        include: {
          pledges: true
        }
      }
    }
  })

  const activePledges = pledges.filter(
    p => p.campaign.status === "ACTIVE"
  )

  if (activePledges.length === 0) {
    return ctx.reply("You have no active pledges.")
  }

  let message = "Your Active Pledges:\n\n"

  activePledges.forEach((p, index) => {
    const totalPledgers = p.campaign.pledges.length

    const share = calculateShare(
      p.campaign.targetAmount,
      totalPledgers
    )

    message += 
      `Campaign ${index + 1}: ${p.campaign.title}\n` +
      `Total Pledges: ${totalPledgers}. Your current contribution: $${share}\n\n`
  })

  ctx.reply(message)
})

bot.command('completed', async (ctx) => {
  const user = await getOrCreateUser(ctx)

  const pledges = await prisma.pledge.findMany({
    where: { userId: user.id },
    include: {
      campaign: {
        include: {
          pledges: true
        }
      }
    }
  })

  const completedPledges = pledges.filter(
    p => p.campaign.status === "CLOSED"
  )

  if (completedPledges.length === 0) {
    return ctx.reply("You have no completed contributions.")
  }

  let message = "Your Completed Contributions:\n\n"
  let total = 0

  completedPledges.forEach((p, index) => {
    const totalPledgers = p.campaign.pledges.length
    const amount = p.finalAmount || 0

    total += amount

    message += 
      `Campaign ${index + 1}: ${p.campaign.title} - $${amount.toFixed(2)} (Total Pledges: ${totalPledgers})\n`
  })

  message += `\nTotal Contributions: $${total.toFixed(2)}`

  ctx.reply(message)
})

async function closeCampaign(campaignId) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { pledges: true }
  })

  if (!campaign) throw new Error("Campaign not found")

  const totalPledgers = campaign.pledges.length

  const minPledgers = getMinPledgers(
    campaign.targetAmount,
    campaign.maxContributionCap
  )

  // ❌ FAIL CASE
  if (totalPledgers < minPledgers) {

    // Delete all pledges
    await prisma.pledge.deleteMany({
      where: { campaignId }
    })

    // Update campaign status
    await prisma.campaign.update({
      where: { id: campaignId },
      data: { status: "FAILED" }
    })

    return {
      campaign,
      status: "FAILED",
      totalPledgers,
      minPledgers
    }
  }

  // ✅ SUCCESS CASE
  const finalShare = campaign.targetAmount / totalPledgers

  await prisma.pledge.updateMany({
    where: { campaignId },
    data: { finalAmount: finalShare }
  })

  await prisma.campaign.update({
    where: { id: campaignId },
    data: { status: "CLOSED" }
  })

  return {
    campaign,
    status: "SUCCESS",
    finalShare,
    totalPledgers
  }
}

bot.command('close', async (ctx) => {
  const userId = ctx.from.id.toString()

  if (userId !== ADMIN_ID) {
    return ctx.reply("❌ Not authorized")
  }

  const campaignId = parseInt(ctx.message.text.split(" ")[1])

  if (!campaignId) {
    return ctx.reply("Usage: /close <campaignId>")
  }

  try {
    const result = await closeCampaign(campaignId)

    if (result.status === "FAILED") {
      await ctx.reply(
        `❌ Campaign FAILED\n\n` +
        `Required: ${result.minPledgers}\n` +
        `Actual: ${result.totalPledgers}`
      )
    } else {
      await ctx.reply(
        `✅ Campaign CLOSED\n\n` +
        `Final Share: $${result.finalShare.toFixed(2)}`
      )
    }

    await notifyUsers(campaignId, result)

  } catch (err) {
    console.error(err)
    ctx.reply("Error closing campaign")
  }
})

async function notifyUsers(campaignId, result) {
  const pledges = await prisma.pledge.findMany({
    where: { campaignId },
    include: { user: true }
  })

  for (const pledge of pledges) {
    try {
      let message = ""

      if (result.status === "FAILED") {
        message =
          `❌ Campaign Failed: ${result.campaign.title}\n\n` +
          `Minimum required pledgers: ${result.minPledgers}\n` +
          `Actual pledgers: ${result.totalPledgers}\n\n` +
          `No contributions were charged.`
      } else {
        message =
          `🎉 Campaign सफल: ${result.campaign.title}\n\n` +
          `Final Contribution: $${result.finalShare.toFixed(2)}\n\n` +
          `Thank you for your support! 🙏`
      }

      await bot.telegram.sendMessage(
        pledge.user.telegramId,
        message
      )

    } catch (err) {
      console.error("Notification failed:", pledge.user.telegramId)
    }
  }
}

bot.command('completed', async (ctx) => {
  const user = await getOrCreateUser(ctx)

  const pledges = await prisma.pledge.findMany({
    where: { userId: user.id },
    include: { campaign: true }
  })

  const completed = pledges.filter(p => p.campaign.status === "CLOSED")

  if (completed.length === 0) {
    return ctx.reply("You have no completed contributions.")
  }

  let message = "Your Completed Contributions:\n\n"
  let total = 0

  completed.forEach((p, index) => {
    const amount = p.finalAmount || 0
    total += amount

    message += 
      `Campaign ${index + 1}: ${p.campaign.title} - $${amount.toFixed(2)}\n`
  })

  message += `\nTotal Contributions: $${total.toFixed(2)}`

  ctx.reply(message)
})

function getMinPledgers(targetAmount, maxCap) {
  return Math.ceil(targetAmount / maxCap)
}

function getRemainingPledgers(targetAmount, maxCap, currentPledgers) {
  const minPledgers = Math.ceil(targetAmount / maxCap)
  return Math.max(minPledgers - currentPledgers, 0)
}


bot.on('text', async (ctx) => {
  if (ctx.message.text.startsWith("/start")) return  // ignore /start here

  const user = await getOrCreateUser(ctx)

  await prisma.feedback.create({
    data: {
      userId: user.id,
      campaignId: 1, // later we can make this dynamic
      type: "general",
      text: ctx.message.text
    }
  })

  ctx.reply("🙏 Thanks for your feedback!")
})

bot.launch()