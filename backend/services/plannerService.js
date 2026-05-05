const openai = require('../config/openai');
const logger = require('../utils/logger');

async function generatePlan(query) {
  try {
    logger.info('Generating plan for query...');
    const completion = await openai.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT,
      messages: [
        { role: 'system', content: 'You are an internal planning agent. Given a user query, produce a JSON plan outlining the task type and sections needed. Return ONLY valid JSON like {"type": "comparison", "sections": ["Intro", "Points"]}. Do not use markdown backticks.' },
        { role: 'user', content: query }
      ],
      temperature: 0.1
    });

    let planContent = completion.choices[0].message.content.trim();
    
    if (planContent.startsWith('```json')) {
      planContent = planContent.replace(/^```json/, '').replace(/```$/, '').trim();
    } else if (planContent.startsWith('```')) {
      planContent = planContent.replace(/^```/, '').replace(/```$/, '').trim();
    }
    
    return JSON.parse(planContent);
  } catch (err) {
    logger.warn(`Planner failed, falling back to default plan. Error: ${err.message}`);
    return { type: "general", sections: ["Response"] };
  }
}

module.exports = { generatePlan };
